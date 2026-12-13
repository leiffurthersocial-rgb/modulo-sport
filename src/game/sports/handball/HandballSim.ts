import { getDebug } from "@/stores/debugStore";
import { passiveMods } from "@/game/characters/passives";
import { captainTeamNames, lineups } from "../teamNames";
import { AbilitySystem, HANDBALL_ABILITIES, type FlightSpecial } from "./handballAbilities";
import * as THREE from "three";
import { handsPlay } from "@/game/player/fpHands";
import type { RapierRigidBody } from "@react-three/rapier";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { InputManager } from "@/game/core/InputManager";
import { Groups } from "@/game/core/physicsGroups";
import { createPose } from "@/game/characters/CharacterAvatar";
import { CharacterRegistry, attributeFactors, errorScale } from "@/game/characters/CharacterRegistry";
import type { CharacterDefinition } from "@/game/characters/characterTypes";
import { handPosition, lookDirection, playerRuntime } from "@/game/player/playerRuntime";
import { emptyStats, getMatch, type MatchPhase } from "@/stores/matchStore";
import { AbilityFx } from "@/game/effects/abilityFx";
import type { HallDimensions } from "../types";
import { handballGeometry, type HandballCourtGeometry } from "./handballCourt";
import { AI_SKILL, type AISkill, type Difficulty, type HandballRules } from "./handballRules";
import type { Athlete, FlightInfo, GoalPlacement, SimEvent, TeamId } from "./handballTypes";
import { GRAVITY, ballisticVelocity, clamp, crossingAtPlane, rand, yawTowards } from "./handballMath";
import { updateAI } from "./handballAI";
import { createModeController, type ModeController, type HandballModeId } from "./handballModes";

export interface SimConfig {
  modeId: HandballModeId;
  rules: HandballRules;
  difficulty: Difficulty;
  humanCharacterId: string;
  hall: HallDimensions;
  ballRadius: number;
}

const TEAM_NAMES: [string, string] = ["Lime", "Orange"];

/** The human's steal attempt (interact key near the ball carrier). */
export const HUMAN_STEAL = { chance: 0.28, range: 1.7, cooldown: 0.7, failCooldown: 1.2 };
const TEAM_COLORS: [string, string] = ["#c6ff3d", "#ff7a2f"];

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _look = new THREE.Vector3();

/**
 * HandballSim — the complete handball simulation, independent of React.
 * Owns athletes, ball possession, throwing/catching, rule enforcement,
 * goal detection and the match phase machine. The mode controller adds
 * mode-specific flow (quick match, free play, training).
 */
export class HandballSim {
  readonly cfg: SimConfig;
  readonly geo: HandballCourtGeometry;
  readonly skill: AISkill;
  readonly goals: [GoalPlacement, GoalPlacement];
  readonly athletes: Athlete[] = [];
  readonly human: Athlete;
  readonly mode: ModeController;

  ball = {
    body: null as RapierRigidBody | null,
    holder: null as Athlete | null,
    lastTouch: null as Athlete | null,
    lastPass: null as { from: Athlete; to: Athlete; time: number } | null,
    flight: null as FlightInfo | null,
    pos: new THREE.Vector3(0, 1, 0),
    vel: new THREE.Vector3(),
    prevPos: new THREE.Vector3(0, 1, 0),
    dribblePhase: 0,
    dribbleBounce: 0,
    slowTime: 0,
  };

  time = 0;
  phase: MatchPhase = "countdown";
  phaseTimer = 0;
  clock = 0;
  score: [number, number] = [0, 0];
  teamShots: [number, number] = [0, 0];
  /** What happens when the current stoppage/countdown ends. */
  pendingRestart: { team: TeamId; kind: "throw-off" | "throw-in" | "keeper" | "free-throw"; taker?: Athlete } | null = null;
  humanCharge = 0;
  humanCharging = false;
  humanActionCooldown = 0;
  passStreak = 0;
  goalStreak = 0;
  /** Arcade twist: the next goal counts double. */
  goldenBall = false;
  private flightCounter = 0;
  private uiTimer = 0;
  private listeners = new Set<(e: SimEvent) => void>();
  private lastCountdownSecond = -1;
  /** A teammate was asked to pass to the human. */
  callForPassUntil = 0;
  /** Sim time the human last had the ball; teammates feed them more the longer it's been. */
  humanLastBall = 0;
  readonly abilities: AbilitySystem = new AbilitySystem(this);

  constructor(cfg: SimConfig) {
    this.cfg = cfg;
    this.geo = handballGeometry(cfg.hall, cfg.rules.goal.width);
    this.skill = AI_SKILL[cfg.difficulty];
    this.goals = [
      { team: 0, x: this.geo.goalLineX[0], dir: -1 },
      { team: 1, x: this.geo.goalLineX[1], dir: 1 },
    ];
    const humanChar = CharacterRegistry.get(cfg.humanCharacterId);
    this.human = this.createAthlete("human", humanChar, 0, "field", true, 0);
    this.athletes.push(this.human);
    getMatch().reset();
    this.mode = createModeController(this);
    this.mode.setupTeams();
    this.abilities.init();
    this.teamNames = captainTeamNames(this.athletes, TEAM_NAMES);
    getMatch().patch({
      teamNames: this.teamNames,
      teamColors: TEAM_COLORS,
      carryRule: cfg.rules.carryRule,
      lineups: cfg.modeId === "quick-match" ? lineups(this.athletes) : null,
    });
  }

  // ------------------------------------------------------------------ setup helpers
  createAthlete(id: string, character: CharacterDefinition, team: TeamId, role: "field" | "keeper", isHuman: boolean, slot: number): Athlete {
    const f = attributeFactors(character.attributes, passiveMods(character));
    return {
      id,
      name: character.name,
      team,
      role,
      isHuman,
      character,
      factors: f,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0,
      pose: createPose(),
      body: null,
      ai: {
        state: role === "keeper" ? "keeper" : "idle",
        target: new THREE.Vector3(),
        decisionTimer: rand(0, 0.5),
        cutUntil: 0,
        laneZ: null,
        reactTimer: 0,
        stealCooldown: rand(0.5, 1.5),
        personality: { aggression: rand(0.3, 1), width: rand(0.7, 1.2), depth: rand(-1, 1), laziness: rand(0, 0.35), phase: rand(0, 10) },
        slot,
        diving: false,
      },
      holdTime: 0,
      carryDistance: 0,
      passPreview: false,
      ability: null,
      stun: 0,
      hotHand: 0,
      onFire: 0,
      burst: 0,
      abilityFlash: 0,
      dribbling: false,
      hasDribbled: false,
      catchCooldown: 0,
      rolledFlight: -1,
      stats: emptyStats(),
    };
  }

  /** Adds AI players. Characters are drawn from the roster (excluding the human's). */
  /** Classmates not yet on court, shuffled; refilled only when everyone is playing. */
  private deck: CharacterDefinition[] = [];

  private dealCharacter(): CharacterDefinition {
    if (this.deck.length === 0) {
      this.deck = CharacterRegistry.all().filter((c) => c.id !== this.human.character.id);
      for (let i = this.deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
      }
    }
    return this.deck.pop()!;
  }

  addAI(team: TeamId, fieldCount: number, keeper: boolean) {
    const teamField = this.athletes.filter((a) => a.team === team && a.role === "field").length;
    for (let i = 0; i < fieldCount; i++) {
      this.athletes.push(this.createAthlete(`t${team}-f${i}`, this.dealCharacter(), team, "field", false, teamField + i));
    }
    if (keeper) {
      this.athletes.push(this.createAthlete(`t${team}-gk`, this.dealCharacter(), team, "keeper", false, 0));
    }
  }

  on(fn: (e: SimEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(e: SimEvent) {
    this.listeners.forEach((fn) => fn(e));
  }

  attackDir(team: TeamId) {
    return team === 0 ? 1 : -1;
  }

  /** Goal attacked by `team`. */
  targetGoal(team: TeamId) {
    return this.goals[team === 0 ? 1 : 0];
  }

  ownGoal(team: TeamId) {
    return this.goals[team];
  }

  private areaBallTime = 0;

  /**
   * A loose ball that settles in a goal area (where field players may not go)
   * belongs to that keeper; without a keeper it is rolled back out onto the court.
   */
  private collectAreaBall(dt: number) {
    const b = this.ball;
    const goal = b.pos.y < 1.3 && Math.hypot(b.vel.x, b.vel.z) < 4.5 ? this.goals.find((g) => this.goalAreaDistance(b.pos, g) < 0) : undefined;
    if (!goal) {
      this.areaBallTime = 0;
      return;
    }
    this.areaBallTime += dt;
    if (this.areaBallTime < 0.6) return;
    this.areaBallTime = 0;
    const keeper = this.keeperOf(goal.team);
    if (keeper && !keeper.isHuman) {
      this.giveBall(keeper);
      return;
    }
    // Keeper-less (or human keeper far away): roll it out past the area edge.
    if (keeper?.isHuman && keeper.pos.distanceTo(b.pos) < 4) return;
    const p = new THREE.Vector3(goal.x - goal.dir * (this.geo.goalAreaRadius + 1), 0.3, clamp(b.pos.z, -3, 3));
    this.dropBall(p);
  }

  keeperOf(team: TeamId) {
    return this.athletes.find((a) => a.team === team && a.role === "keeper") ?? null;
  }

  teammates(a: Athlete) {
    return this.athletes.filter((o) => o !== a && o.team === a.team);
  }

  opponents(a: Athlete) {
    return this.athletes.filter((o) => o.team !== a.team);
  }

  /** Distance from point to the goal-area edge (negative = inside the area). */
  goalAreaDistance(p: THREE.Vector3, goal: GoalPlacement) {
    const gw = this.geo.goalWidth / 2;
    const cz = clamp(p.z, -gw, gw);
    const d = Math.hypot(p.x - goal.x, p.z - cz);
    // Only the court side counts
    const onCourt = (p.x - goal.x) * -goal.dir > 0;
    return onCourt ? d - this.geo.goalAreaRadius : -1;
  }

  insideAnyGoalArea(p: THREE.Vector3) {
    return this.goals.some((g) => this.goalAreaDistance(p, g) < 0);
  }

  // ------------------------------------------------------------------ placement
  /** Formation spot for an athlete (used for throw-offs and resets). */
  formationSpot(a: Athlete, attacking: boolean, out = new THREE.Vector3()) {
    const d = this.attackDir(a.team);
    const hx = this.geo.length / 2;
    const hz = this.geo.width / 2;
    if (a.role === "keeper") return out.set(this.ownGoal(a.team).x + d * 0.7, 0, 0);
    const field = this.athletes.filter((o) => o.team === a.team && o.role === "field");
    const i = field.indexOf(a);
    const n = field.length;
    const z = n === 1 ? 0 : -hz + 2 + ((hz * 2 - 4) * i) / (n - 1);
    const x = attacking ? -d * (1.2 + (i % 2) * 2) : -d * (4 + (i % 2) * 2.5);
    return out.set(clamp(x, -hx + 1, hx - 1), 0, z * 0.85);
  }

  placeAthlete(a: Athlete, p: THREE.Vector3, yaw: number) {
    a.pos.copy(p);
    a.vel.set(0, 0, 0);
    a.yaw = yaw;
    if (a.isHuman) playerRuntime.teleport(p.clone(), yaw);
    else a.body?.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
  }

  /** Reset everyone into throw-off formation; `team` takes the throw-off. */
  setupThrowOff(team: TeamId) {
    for (const a of this.athletes) {
      const attacking = a.team === team;
      this.formationSpot(a, attacking, _v);
      const goal = this.targetGoal(a.team);
      this.placeAthlete(a, _v.clone(), yawTowards(_v, new THREE.Vector3(goal.x, 0, 0)));
    }
    const takers = this.athletes.filter((a) => a.team === team && a.role === "field");
    const taker = takers.find((a) => a.isHuman) ?? takers[0];
    if (taker) {
      const d = this.attackDir(team);
      this.placeAthlete(taker, new THREE.Vector3(-d * 0.4, 0, 0), yawTowards(new THREE.Vector3(-d * 0.4, 0, 0), new THREE.Vector3(d * 10, 0, 0)));
      this.giveBall(taker, false);
    }
    this.pendingRestart = { team, kind: "throw-off", taker };
  }

  // ------------------------------------------------------------------ phases
  setPhase(phase: MatchPhase, timer = 0) {
    this.phase = phase;
    this.phaseTimer = timer;
    this.lastCountdownSecond = -1;
    playerRuntime.frozen = phase === "countdown" || phase === "goal" || phase === "ended";
    getMatch().patch({ phase });
  }

  // ------------------------------------------------------------------ ball control
  setBallBody(body: RapierRigidBody | null) {
    this.ball.body = body;
  }

  giveBall(a: Athlete, sound = true) {
    const b = this.ball;
    const prevFlight = b.flight;
    b.holder = a;
    b.lastTouch = a;
    b.flight = null;
    b.slowTime = 0;
    if (a.isHuman) this.humanLastBall = this.time;
    a.holdTime = 0;
    a.ai.pressReacted = false;
    a.ai.laneZ = null;
    a.carryDistance = 0;
    a.dribbling = false;
    a.hasDribbled = false;
    if (a.isHuman) playerRuntime.odometer = 0;
    const body = b.body;
    if (body) {
      body.setGravityScale(0, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      body.collider(0)?.setCollisionGroups(Groups.ballHeld);
    }
    if (sound) {
      const speed = prevFlight ? b.vel.length() : 3;
      AudioManager.play("catch", clamp(speed / 14, 0.35, 1), a.pos);
      if (a.isHuman && speed > 9) CameraEffects.impulse(0.12);
    }
    a.pose.action = "catch";
    a.pose.actionTime = 0;
    if (a.isHuman && sound) handsPlay("catch", 0.22);
  }

  /** Release the ball with a velocity. */
  throwBall(
    a: Athlete,
    from: THREE.Vector3,
    velocity: THREE.Vector3,
    kind: "shot" | "pass" | "loose",
    receiver: Athlete | null = null,
    spin?: THREE.Vector3,
    extra?: { special: FlightSpecial | null; magnusBoost?: number },
  ) {
    const b = this.ball;
    const body = b.body;
    if (a.isHuman) handsPlay(kind === "pass" ? "pass" : "throw", kind === "pass" ? 0.3 : 0.38);
    b.holder = null;
    b.lastTouch = a;
    a.catchCooldown = 0.4;
    a.holdTime = 0;
    a.dribbling = false;
    this.flightCounter++;
    let defendingTeam: TeamId | null = null;
    let onTarget = false;
    let special: FlightSpecial | null = null;
    let magnusBoost = 1;
    let curveAimZ: number | undefined;
    let curveUntilX: number | undefined;
    if (kind === "shot") {
      // On target is judged on the aimed line (a curve leaves wide on purpose).
      const goal = this.targetGoal(a.team);
      defendingTeam = goal.team;
      const c = crossingAtPlane(from, velocity, goal.x);
      onTarget = !!c && Math.abs(c.z) < this.geo.goalWidth / 2 - 0.05 && c.y > 0 && c.y < this.cfg.rules.goal.height - 0.05;
      const s = spin ?? new THREE.Vector3(-velocity.z, 0, velocity.x).normalize().multiplyScalar(-velocity.length() * 0.6);
      const mod = this.abilities.modifyShot(a, from, velocity, s);
      special = mod.special;
      magnusBoost = mod.magnusBoost;
      curveAimZ = mod.curveAimZ;
      if (curveAimZ !== undefined) curveUntilX = goal.x;
      spin = s;
    } else if (extra) {
      special = extra.special;
      magnusBoost = extra.magnusBoost ?? 1;
    }
    b.flight = {
      id: this.flightCounter,
      kind,
      thrower: a,
      receiver,
      speed: velocity.length(),
      origin: from.clone(),
      defendingTeam,
      onTarget,
      startedAt: this.time,
      special,
      magnusBoost,
      curveAimZ,
      curveUntilX,
    };
    if (body) {
      body.setTranslation({ x: from.x, y: from.y, z: from.z }, true);
      body.setGravityScale(1, true);
      body.collider(0)?.setCollisionGroups(Groups.ball);
      body.setLinvel({ x: velocity.x, y: velocity.y, z: velocity.z }, true);
      const s = spin ?? new THREE.Vector3(-velocity.z, 0, velocity.x).normalize().multiplyScalar(-velocity.length() * 0.6);
      body.setAngvel({ x: s.x, y: s.y, z: s.z }, true);
    }
    b.pos.copy(from);
    b.prevPos.copy(from);
    b.vel.copy(velocity);
    a.pose.action = "throw";
    a.pose.actionTime = 0;
    AudioManager.play("throw", clamp(velocity.length() / 20, 0.2, 1), from);

    if (kind === "shot") {
      a.stats.shots++;
      if (onTarget) a.stats.shotsOnTarget++;
      this.teamShots[a.team]++;
    } else if (kind === "pass") {
      a.stats.passes++;
    }
  }

  /** Free ball dropped at a point (used for restarts / free play). */
  dropBall(p: THREE.Vector3) {
    const b = this.ball;
    b.holder = null;
    b.flight = null;
    const body = b.body;
    if (body) {
      body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
      body.setGravityScale(1, true);
      body.collider(0)?.setCollisionGroups(Groups.ball);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    b.pos.copy(p);
    b.prevPos.copy(p);
  }

  /** AI pass helper: computes a leading ballistic pass to `to`. */
  passTo(from: Athlete, to: Athlete, error = 0) {
    error *= passiveMods(from.character).passError;
    const release = this.holdPoint(from, _v.clone());
    const base = clamp(7 + release.distanceTo(to.pos) * 0.55, 8, 15) * from.factors.passing;
    const mod = this.abilities.modifyPass(from, to, base, error);
    const lead = (to.isHuman ? 0.25 : 0.45) * (base / mod.speed);
    const target = to.pos.clone().addScaledVector(to.vel, lead);
    target.y = to.pos.y + 1.25;
    target.x += rand(-mod.error, mod.error);
    target.z += rand(-mod.error, mod.error);
    const vel = ballisticVelocity(release, target, mod.speed);
    let spin: THREE.Vector3 | undefined;
    if (mod.special === "curve") {
      // Throw wide on the opposite side and let the curl bring it in.
      const right = new THREE.Vector3(-vel.z, 0, vel.x).normalize();
      vel.addScaledVector(right, -mod.spin * 2.4);
      spin = new THREE.Vector3(0, -mod.spin * 60, 0);
    }
    this.throwBall(from, release, vel, "pass", to, spin, { special: mod.special, magnusBoost: mod.special === "curve" ? 3.2 : 1 });
    this.ball.lastPass = { from, to, time: this.time };
  }

  /** Where an athlete holds the ball (AI: in front of the chest). */
  holdPoint(a: Athlete, out: THREE.Vector3) {
    if (a.isHuman) return handPosition(out, this.humanCharge);
    const s = a.character.appearance.height / 1.75;
    const fx = -Math.sin(a.yaw);
    const fz = -Math.cos(a.yaw);
    const rx = Math.cos(a.yaw);
    const rz = -Math.sin(a.yaw);
    if (a.role === "keeper") return out.set(a.pos.x + fx * 0.35, a.pos.y + 1.15 * s, a.pos.z + fz * 0.35);
    return out.set(a.pos.x + fx * 0.32 + rx * 0.22, a.pos.y + 1.05 * s, a.pos.z + fz * 0.32 + rz * 0.22);
  }

  // ------------------------------------------------------------------ frame update
  update(dt: number, realDt = dt) {
    this.time += dt;
    this.syncHuman(dt);
    this.mode.update(dt);

    for (const a of this.athletes) {
      a.catchCooldown = Math.max(0, a.catchCooldown - dt);
      a.pose.actionTime += dt;
      if ((a.pose.action === "throw" && a.pose.actionTime > 0.5) || (a.pose.action === "catch" && a.pose.actionTime > 0.35) || (a.pose.action === "jump" && a.pose.actionTime > 0.6) || (a.pose.action === "stagger" && a.pose.actionTime > 0.8) || (a.pose.action === "celebrate" && this.phase !== "goal" && a.pose.actionTime > 0.3)) {
        a.pose.action = "idle";
      }
    }

    const live = this.phase === "live";
    if (live || this.phase === "countdown") this.humanActions(dt, live);
    if (this.mode.aiEnabled && !getDebug().aiFrozen) updateAI(this, dt);
    this.updateBall(dt);
    if (live) this.enforceCarryRules(dt);
    this.abilities.update(dt, realDt, live);
    this.updatePassPreview();
    this.publish(dt);
  }

  private syncHuman(dt: number) {
    const h = this.human;
    const moved = Math.hypot(playerRuntime.position.x - h.pos.x, playerRuntime.position.z - h.pos.z);
    h.pos.copy(playerRuntime.position);
    h.vel.copy(playerRuntime.velocity);
    h.yaw = playerRuntime.yaw;
    if (this.ball.holder === h && !h.dribbling && playerRuntime.grounded) h.carryDistance += moved;
    if (this.ball.holder === h) h.holdTime += dt;
    playerRuntime.speedMultiplier = (this.ball.holder === h ? 0.93 : 1) * this.abilities.speedFactor(h);
  }

  // ------------------------------------------------------------------ human input
  private humanActions(dt: number, live: boolean) {
    const h = this.human;
    const b = this.ball;
    this.humanActionCooldown = Math.max(0, this.humanActionCooldown - dt);
    const holding = b.holder === h;

    if (holding) {
      // Dribble
      const speed = Math.hypot(h.vel.x, h.vel.z);
      {
        h.dribbling = speed > 1.2 && !this.humanCharging;
      }

      if (!live) return; // countdown: may hold, not throw
      // Shooting (hold primary to charge)
      if (InputManager.wasPressed("primary")) {
        this.humanCharging = true;
        this.humanCharge = 0;
        h.dribbling = false;
      }
      if (this.humanCharging) {
        this.humanCharge = Math.min(1, this.humanCharge + dt / 0.85);
        if (InputManager.wasReleased("primary") || !InputManager.isDown("primary")) {
          this.humanShoot();
          return;
        }
      }
      if (InputManager.wasPressed("pass") && !this.humanCharging) this.humanPass();
      return;
    }

    this.humanCharging = false;
    this.humanCharge = 0;
    if (!live) return;

    // Without the ball: steal / pick up / call for pass
    const grab = InputManager.wasPressed("interact") || InputManager.wasPressed("primary");
    if (grab && this.humanActionCooldown === 0) {
      if (b.holder && b.holder.team !== h.team) this.tryHumanSteal();
      else if (!b.holder) {
        const d = h.pos.clone().setY(h.pos.y + 1).distanceTo(b.pos);
        if (d < 1.6) this.giveBall(h);
        else if (this.mode.allowBallCall && InputManager.wasPressed("interact")) {
          this.giveBall(h);
          getMatch().toast({ kind: "info", title: "Ball returned" });
        }
      }
    }
    if (InputManager.wasPressed("pass") && b.holder && b.holder.team === h.team && !b.holder.isHuman) {
      this.callForPassUntil = this.time + 2.5;
    }
    if (InputManager.wasPressed("jump")) {
      h.pose.action = "jump";
      h.pose.actionTime = 0;
    }
  }

  private humanShoot() {
    const h = this.human;
    const charge = this.humanCharge;
    this.humanCharging = false;
    this.humanCharge = 0;
    if (this.checkGoalAreaRelease(h)) return;
    const from = handPosition(new THREE.Vector3(), 1);
    lookDirection(_look);
    // Slight upward bias feels natural for a throw from the shoulder.
    _look.y += 0.035 + (1 - charge) * 0.04;
    _look.normalize();
    const power = THREE.MathUtils.lerp(8.5, 21.5, Math.pow(charge, 0.85)) * h.factors.shooting;
    // Running / overcharging adds a little inaccuracy.
    const wobble = (playerRuntime.sprinting ? 0.025 : 0.008) * errorScale(h.factors.shooting) * passiveMods(h.character).aimError;
    _look.x += rand(-wobble, wobble);
    _look.y += rand(-wobble, wobble);
    _look.z += rand(-wobble, wobble);
    const vel = _look.clone().multiplyScalar(power);
    // Strafe input curls the ball (side spin → Magnus curve).
    const strafe = InputManager.getMove().x;
    const spin = new THREE.Vector3(0, -strafe * 25, 0).add(new THREE.Vector3(-vel.z, 0, vel.x).normalize().multiplyScalar(-power * 0.8));
    const goal = this.targetGoal(h.team);
    const toGoal = _v2.set(goal.x - h.pos.x, 0, -h.pos.z);
    const isShot = toGoal.length() < 22 && toGoal.normalize().dot(_v.set(vel.x, 0, vel.z).normalize()) > 0.55;
    this.throwBall(h, from, vel, isShot ? "shot" : "loose", null, spin);
    CameraEffects.impulse(0.06 + charge * 0.12);
    CameraEffects.kickFov(charge * 3);
    if (isShot && charge > 0.75) CameraEffects.punch((charge - 0.75) * 4);
    if (charge > 0.6) AudioManager.play("impact", 0.25 * charge);
    this.humanActionCooldown = 0.25;
  }

  /** Teammate the human's pass would go to: the one closest to the look direction. */
  pickPassTarget(): Athlete | null {
    const h = this.human;
    lookDirection(_look);
    const flat = _v.set(_look.x, 0, _look.z).normalize();
    let best: Athlete | null = null;
    let bestScore = -Infinity;
    for (const t of this.teammates(h)) {
      const to = _v2.copy(t.pos).sub(h.pos).setY(0);
      const dist = to.length();
      if (dist < 1) continue;
      const dot = to.normalize().dot(flat);
      if (dot < 0.2) continue;
      const score = dot * 3 - dist * 0.08 - (t.role === "keeper" ? 1.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  private updatePassPreview() {
    const target = this.ball.holder === this.human && (this.phase === "live" || this.phase === "countdown") ? this.pickPassTarget() : null;
    for (const a of this.athletes) a.passPreview = a === target;
  }

  private humanPass() {
    const h = this.human;
    if (this.checkGoalAreaRelease(h)) return;
    const best = this.pickPassTarget();
    if (best) {
      this.passTo(h, best, 0.15 * errorScale(h.factors.passing));
      best.ai.state = "receive";
    } else {
      // No teammate in view: soft lob in the look direction.
      const from = handPosition(new THREE.Vector3(), 0.5);
      lookDirection(_look);
      _look.y += 0.15;
      this.throwBall(h, from, _look.normalize().multiplyScalar(9 * h.factors.passing), "loose");
    }
    this.humanActionCooldown = 0.2;
  }

  private tryHumanSteal() {
    const h = this.human;
    const holder = this.ball.holder!;
    const to = _v.copy(holder.pos).sub(h.pos).setY(0);
    const dist = to.length();
    lookDirection(_look);
    _look.y = 0;
    const facing = to.normalize().dot(_look.normalize());
    this.humanActionCooldown = HUMAN_STEAL.cooldown;
    if (dist > (this.abilities.is(h, "magnet") ? 2.6 : HUMAN_STEAL.range) || facing < 0.25) return;
    let chance = (holder.role === "keeper" ? 0.15 : HUMAN_STEAL.chance) * h.factors.agility * this.abilities.stealFactor(h);
    if (this.abilities.stealImmune(holder)) chance = 0;
    if (Math.random() < chance) {
      holder.stats.turnovers++;
      h.stats.steals++;
      this.abilities.reward(h, 0.2);
      this.giveBall(h);
      getMatch().toast({ kind: "streak", title: "Steal!", subtitle: `from ${holder.name}` });
      AudioManager.play("chime", 1, undefined, 2);
    } else {
      AudioManager.play("catch", 0.25, holder.pos);
      // Reaching in and missing costs time.
      this.humanActionCooldown = HUMAN_STEAL.failCooldown;
    }
  }

  /** Returns true (and handles the violation) if releasing from inside a goal area on the ground. */
  private checkGoalAreaRelease(a: Athlete) {
    if (!this.cfg.rules.goalAreaRule || this.phase !== "live" || !this.mode.rulesEnforced) return false;
    if (a.isHuman && !playerRuntime.grounded) return false; // jump shots over the area are legal
    if (!this.insideAnyGoalArea(a.pos)) return false;
    this.violation(a, "Goal area");
    return true;
  }

  // ------------------------------------------------------------------ rules
  private enforceCarryRules(dt: number) {
    const h = this.ball.holder;
    if (!h || !this.mode.rulesEnforced) return;
    const r = this.cfg.rules;
    // Goal area: field players may not stand in it with the ball.
    if (r.goalAreaRule && h.role === "field" && (h.isHuman ? playerRuntime.grounded : true) && this.insideAnyGoalArea(h.pos)) {
      this.violation(h, "Goal area");
      return;
    }
    void dt;
  }

  /** Rule violation by `a`: free throw to the other team. */
  violation(a: Athlete, reason: string) {
    if (this.phase !== "live") return;
    a.stats.turnovers++;
    AudioManager.whistle("short");
    const other: TeamId = a.team === 0 ? 1 : 0;
    getMatch().toast({ kind: "warning", title: reason, subtitle: `Free throw ${this.teamName(other)}` });
    this.humanCharging = false;
    this.humanCharge = 0;
    this.startStoppage(other, "free-throw", a.pos);
  }

  teamNames: [string, string] = TEAM_NAMES;

  teamName(t: TeamId) {
    return this.teamNames[t];
  }

  /** Stop play; after a short pause, `team` restarts with the ball near `at`. */
  startStoppage(team: TeamId, kind: "throw-in" | "keeper" | "free-throw", at: THREE.Vector3) {
    const holder = this.ball.holder;
    if (holder) {
      this.ball.holder = null;
      this.dropBall(this.holdPoint(holder, _v.clone()));
    }
    let taker: Athlete | undefined;
    if (kind === "keeper") taker = this.keeperOf(team) ?? undefined;
    if (!taker) {
      const cands = this.athletes.filter((x) => x.team === team && x.role === "field");
      cands.sort((p, q) => p.pos.distanceToSquared(at) - q.pos.distanceToSquared(at));
      taker = cands[0];
    }
    this.pendingRestart = { team, kind, taker };
    this.setPhase("stoppage", 0.9);
  }

  /** Called by mode controllers when a stoppage timer ends. */
  resumeFromStoppage() {
    const r = this.pendingRestart;
    this.pendingRestart = null;
    if (r?.taker) {
      if (r.taker.role === "field" && this.cfg.rules.goalAreaRule) {
        // Make sure the taker is outside any goal area.
        for (const g of this.goals) {
          const d = this.goalAreaDistance(r.taker.pos, g);
          if (d < 0.3) {
            const away = _v.set(r.taker.pos.x - g.x, 0, r.taker.pos.z).normalize();
            const p = new THREE.Vector3(g.x, 0, 0).addScaledVector(away, this.geo.goalAreaRadius + 0.6);
            this.placeAthlete(r.taker, p, yawTowards(p, new THREE.Vector3(0, 0, 0)));
          }
        }
      }
      this.giveBall(r.taker, false);
    }
    AudioManager.whistle("short");
    this.setPhase("live");
  }

  // ------------------------------------------------------------------ ball simulation
  private updateBall(dt: number) {
    const b = this.ball;
    const body = b.body;
    if (!body) return;
    b.prevPos.copy(b.pos);

    if (b.holder) {
      const h = b.holder;
      const p = this.holdPoint(h, _v);
      if (h.dribbling) {
        const floor = this.cfg.ballRadius + 0.01;
        b.dribblePhase += dt * (Math.PI / 0.24);
        const k = Math.abs(Math.sin(b.dribblePhase));
        // Ball travels hand → floor → hand; push it slightly forward.
        p.y = floor + (p.y - 0.15 - floor) * (1 - k) + 0.0;
        const bounceIndex = Math.floor(b.dribblePhase / Math.PI + 0.5);
        if (bounceIndex !== b.dribbleBounce) {
          b.dribbleBounce = bounceIndex;
          AudioManager.play("bounce", 0.5, p);
        }
      }
      body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
      body.setLinvel({ x: h.vel.x, y: 0, z: h.vel.z }, true);
      b.pos.copy(p);
      b.vel.copy(h.vel);
      return;
    }

    const t = body.translation();
    const v = body.linvel();
    b.pos.set(t.x, t.y, t.z);
    b.vel.set(v.x, v.y, v.z);

    // Magnus effect (spin curves the ball slightly).
    const w = body.angvel();
    const m = this.mode.magnus * (b.flight?.magnusBoost ?? 1);
    if (m > 0 && b.vel.lengthSq() > 4) {
      const f = _v2.set(w.y * v.z - w.z * v.y, w.z * v.x - w.x * v.z, w.x * v.y - w.y * v.x).multiplyScalar(m * dt);
      body.applyImpulse({ x: f.x, y: f.y, z: f.z }, true);
    }
    // Banana Curve: bend the shot back onto its aim point until it reaches the goal line.
    const fl = b.flight;
    if (fl?.curveAimZ !== undefined && fl.curveUntilX !== undefined && fl.kind === "shot" && Math.abs(v.x) > 1) {
      const tau = (fl.curveUntilX - b.pos.x) / v.x; // time left to the goal line
      if (tau > 0.03) {
        // Constant sideways pull that lands the ball on the aimed z: z + vz·τ + ½aτ² = aim.
        const acc = clamp((2 * (fl.curveAimZ - (b.pos.z + v.z * tau))) / (tau * tau), -70, 70);
        body.applyImpulse({ x: 0, y: 0, z: acc * body.mass() * dt }, true);
      }
    }

    // Safety: ball escaped the hall somehow.
    const hall = this.cfg.hall;
    if (Math.abs(b.pos.x) > hall.length / 2 + 1 || Math.abs(b.pos.z) > hall.width / 2 + 1 || b.pos.y < -1 || b.pos.y > hall.height + 1) {
      this.dropBall(new THREE.Vector3(0, 1.5, 0));
      return;
    }

    if (this.phase === "live" || this.phase === "goal") this.checkGoal();
    if (this.phase !== "live") return;
    this.checkCatches();
    if (this.ball.holder) return;
    this.mode.checkOutOfBounds();
    if (this.ball.holder || this.phase !== "live") return;
    this.collectAreaBall(dt);

    // Flight bookkeeping: a ball that slowed down is just loose.
    const speed = b.vel.length();
    if (b.flight && speed < 3 && b.pos.y < 0.5) {
      this.mode.onFlightEnded(b.flight);
      b.flight = null;
    }
    b.slowTime = speed < 0.5 ? b.slowTime + dt : 0;
  }

  private checkGoal() {
    const b = this.ball;
    const r = this.cfg.ballRadius;
    const gw = this.geo.goalWidth / 2;
    const gh = this.cfg.rules.goal.height;
    for (const g of this.goals) {
      const beyondNow = (b.pos.x - g.x) * g.dir > r;
      const beyondBefore = (b.prevPos.x - g.x) * g.dir > r;
      if (beyondNow && !beyondBefore && Math.abs(b.pos.z) < gw - r * 0.5 && b.pos.y < gh - r * 0.5 && b.pos.y > 0) {
        if (this.phase !== "live") return;
        const scoringTeam: TeamId = g.team === 0 ? 1 : 0;
        const flight = b.flight;
        const scorer = b.lastTouch && b.lastTouch.team === scoringTeam ? b.lastTouch : null;
        this.emit({ type: "net", goalTeam: g.team, point: b.pos.clone(), velocity: b.vel.clone() });
        {
          const ours = scoringTeam === this.human.team;
          const tc = TEAM_COLORS[scoringTeam];
          // Confetti cannon out of the net back into the hall; smaller for the other team.
          AbilityFx.confetti({ x: g.x, y: 1.2, z: b.pos.z }, [tc, "#ffffff", "#ffd23f", tc], ours ? 200 : 60, { x: -g.dir, z: 0 });
        }
        if (flight?.special) {
          const color = flight.special === "hot" ? "#ffd23f" : HANDBALL_ABILITIES[flight.special].color;
          AbilityFx.burst({ x: g.x, y: 0, z: b.pos.z }, color, 1.6, true);
        }
        this.mode.onGoal(scoringTeam, scorer, flight);
        return;
      }
    }
  }

  private checkCatches() {
    const b = this.ball;
    const f = b.flight;
    const speed = b.vel.length();
    let best: Athlete | null = null;
    let bestD = Infinity;
    for (const a of this.athletes) {
      if (a.catchCooldown > 0) continue;
      if (a.role === "keeper") continue; // keepers handled by save logic
      const s = a.character.appearance.height / 1.75;
      const top = a.pos.y + (a.isHuman ? playerRuntime.eyeHeight + 0.45 : 2.05 * s);
      if (b.pos.y > top || b.pos.y < a.pos.y + 0.05) continue;
      const d = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
      const radius = (a.isHuman ? 0.78 : 0.62) * this.abilities.catchRadiusFactor(a);
      if (d > radius) continue;
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    if (best) {
      const a = best;
      const fid = f?.id ?? -1;
      if (f && a.rolledFlight === fid) return;
      a.rolledFlight = fid;
      // Probability: easy for slow/loose balls and intended receivers.
      let p = a.isHuman ? 0.97 : this.skill.catchChance;
      if (speed > 9) p *= clamp(1 - (speed - 9) / 22, 0.35, 1);
      if (f?.receiver === a) p = Math.min(0.98, p + 0.12);
      else if (f && f.thrower && f.thrower.team !== a.team && f.kind !== "loose") p *= a.isHuman ? 0.85 : 0.55; // interception
      if (b.pos.y < 0.35 && speed < 5) p = 1;
      if (this.abilities.catchCertain(a)) p = 1;
      if (Math.random() < p) this.onCatch(a);
      else a.catchCooldown = 0.35;
      return;
    }
    this.keeperSaves();
  }

  private onCatch(a: Athlete) {
    const f = this.ball.flight;
    if (f && f.thrower && f !== null) {
      if (f.kind === "pass" && f.thrower.team === a.team && f.thrower !== a) {
        f.thrower.stats.passesCompleted++;
        this.abilities.reward(f.thrower, 0.06);
        this.abilities.reward(a, 0.03);
        if (f.thrower.isHuman) {
          this.passStreak++;
          this.human.stats.bestStreak = Math.max(this.human.stats.bestStreak, this.passStreak);
          if (this.passStreak === 3 || this.passStreak === 5 || this.passStreak % 10 === 0) {
            getMatch().toast({ kind: "streak", title: `Pass streak ×${this.passStreak}`, subtitle: "Keep it moving" });
            AudioManager.play("chime", 1, undefined, this.passStreak);
          }
        }
      } else if (f.thrower.team !== a.team && f.kind !== "loose") {
        // Interception
        a.stats.steals++;
        this.abilities.reward(a, 0.2);
        f.thrower.stats.turnovers++;
        if (f.thrower.isHuman) this.passStreak = 0;
        if (a.isHuman) {
          getMatch().toast({ kind: "streak", title: "Intercepted!" });
          AudioManager.play("chime", 1, undefined, 3);
        }
      }
    }
    this.giveBall(a);
  }

  private keeperSaves() {
    const b = this.ball;
    const f = b.flight;
    if (!f || f.kind === "loose" && b.vel.length() < 4) {
      // Loose slow ball near the keeper: pick it up.
      for (const k of this.athletes) {
        if (k.role !== "keeper" || k.catchCooldown > 0) continue;
        if (Math.hypot(b.pos.x - k.pos.x, b.pos.z - k.pos.z) < 0.7 && b.pos.y < 1.8) {
          this.giveBall(k);
          return;
        }
      }
      if (!f) return;
    }
    for (const k of this.athletes) {
      if (k.role !== "keeper" || k.catchCooldown > 0 || k.rolledFlight === f.id) continue;
      const goal = this.ownGoal(k.team);
      // Ball must be heading toward this keeper's goal.
      if (b.vel.x * goal.dir <= 0 && f.kind === "shot") continue;
      const s = k.character.appearance.height / 1.75;
      const chest = _v.set(k.pos.x, k.pos.y + 1.05 * s, k.pos.z);
      const reach = this.skill.keeperReach * (k.ai.diving ? 1.2 : 1);
      const dx = Math.abs(b.pos.x - chest.x);
      if (dx > 0.45) continue;
      const lateral = Math.hypot(b.pos.z - chest.z, (b.pos.y - chest.y) * 0.8);
      if (lateral > reach) continue;
      k.rolledFlight = f.id;
      const speed = b.vel.length();
      let p = this.skill.keeperSave * clamp(1.25 - lateral / reach, 0.2, 1.1);
      if (speed > 15) p *= clamp(1 - (speed - 15) / 18, 0.45, 1);
      if (f.thrower?.isHuman) p *= 0.92;
      p *= this.abilities.saveFactor(f);
      if (Math.random() < p) {
        k.stats.saves++;
        if (speed < 13 || lateral < reach * 0.45) {
          this.giveBall(k);
        } else {
          // Parry
          const body = b.body!;
          const nv = new THREE.Vector3(-b.vel.x * 0.35, Math.abs(b.vel.y) * 0.4 + rand(1, 3), b.vel.z * 0.4 + rand(-3, 3));
          body.setLinvel({ x: nv.x, y: nv.y, z: nv.z }, true);
          b.lastTouch = k;
          b.flight = { ...f, id: ++this.flightCounter, kind: "loose", thrower: k, receiver: null };
          AudioManager.play("catch", 0.9, b.pos);
          k.catchCooldown = 0.5;
        }
        k.pose.action = "catch";
        k.pose.actionTime = 0;
        this.mode.onSave(k, f);
        return;
      }
    }
  }

  // ------------------------------------------------------------------ collisions (from the ball body)
  onBallCollision(kind: string, intensity: number) {
    const b = this.ball;
    if (b.holder) return;
    if (kind === "post") {
      AudioManager.play("post", intensity, b.pos);
      this.emit({ type: "post", point: b.pos.clone() });
      if (intensity > 0.5) CameraEffects.impulse(0.08);
    } else if (kind === "net") {
      AudioManager.play("net", intensity, b.pos);
      const g = b.pos.x < 0 ? 0 : 1;
      this.emit({ type: "net", goalTeam: g as TeamId, point: b.pos.clone(), velocity: b.vel.clone() });
    } else if (kind === "target") {
      // handled by training mode via sensor
    } else {
      AudioManager.play("bounce", intensity, b.pos);
    }
  }

  // ------------------------------------------------------------------ UI publish
  private publish(dt: number) {
    this.uiTimer += dt;
    const m = getMatch();
    const h = this.human;
    const holding = this.ball.holder === h;
    const near = !this.ball.holder && h.pos.clone().setY(h.pos.y + 1).distanceTo(this.ball.pos) < 1.6;
    const holder = this.ball.holder;
    const canSteal = !!holder && holder.team !== h.team && holder.pos.distanceTo(h.pos) < 1.8;
    const ab = h.ability;
    if (ab) {
      m.patch({
        abilityName: ab.def.name,
        abilityGlyph: ab.def.glyph,
        abilityColor: ab.def.color,
        abilityDescription: ab.def.tagline,
        abilityCharge: Math.floor(ab.charge * 50) / 50,
        abilityLeft: ab.active && ab.def.duration > 0 ? Math.ceil((ab.left / ab.def.duration) * 50) / 50 : 0,
        abilityArmed: ab.armed,
        abilityArmedHint: ab.def.armedHint ?? "",
        abilityId: ab.def.id,
        abilityFlying: this.abilities.skyFlying && !playerRuntime.grounded,
      });
    }
    m.patch({
      charge: this.humanCharging ? this.humanCharge : 0,
      hasBall: holding,
      nearBall: near,
      canSteal,
    });
    if (this.uiTimer < 0.1) return;
    this.uiTimer = 0;
    m.patch({
      score: this.score[0] === m.score[0] && this.score[1] === m.score[1] ? m.score : [this.score[0], this.score[1]],
      clock: this.clock,
      possession: holder ? holder.team : -1,
      stamina: playerRuntime.stamina,
      streak: this.passStreak,
      stats: { ...h.stats },
    });
  }

  /** Countdown helper for modes: beeps each second. */
  tickCountdown() {
    const s = Math.ceil(this.phaseTimer);
    if (s !== this.lastCountdownSecond) {
      this.lastCountdownSecond = s;
      getMatch().patch({ countdown: s });
      if (s > 0 && s <= 3) AudioManager.ui_("tick");
    }
  }

  get gravity() {
    return GRAVITY;
  }
}
