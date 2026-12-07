import * as THREE from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { handPosition, lookDirection, playerRuntime } from "@/game/player/playerRuntime";
import { CharacterRegistry, attributeFactors } from "@/game/characters/CharacterRegistry";
import { createPose, type AvatarPose } from "@/game/characters/CharacterAvatar";
import type { CharacterDefinition } from "@/game/characters/characterTypes";
import { getMatch, type MatchResult } from "@/stores/matchStore";
import { getSettings } from "@/stores/settingsStore";
import { getDebug } from "@/stores/debugStore";
import { roster } from "@/data/characters/roster";
import type { Difficulty } from "../handball/handballRules";
import { AbilityState } from "../handball/handballAbilities";
import { angleDiff, clamp, rand, yawTowards } from "../handball/handballMath";
import { VB_COURT } from "./index";
import { volleyballAbilityFor, type VolleyballAbilityDef, type VolleyballAbilityId } from "./volleyballAbilities";

/**
 * Volleyball simulation (pure TS, no React).
 *
 * The ball uses its own deterministic integrator (gravity + light drag +
 * optional "float" wobble) instead of the physics engine, so the AI can
 * predict its path exactly with the same code. Team 0 (the human's team)
 * plays on the -x half, team 1 on the +x half; the net is the plane x = 0.
 */
export type VTeam = 0 | 1;
export type VModeId = "match" | "spike-practice";
export type VPhase = "countdown" | "serve" | "rally" | "point" | "ended";

export const VB_TEAM_NAMES: [string, string] = ["Lime", "Orange"];
export const VB_TEAM_COLORS: [string, string] = ["#c6ff3d", "#ff7a2f"];

const G = 9.81;
const DRAG = 0.0055;
const BALL_R = 0.105;
const NET_HALF = 4.5; // antennas
const NET_DEPTH = 1.0;
const POST_Z = 5.0;

export interface VStats {
  kills: number;
  aces: number;
  blocks: number;
  digs: number;
  sets: number;
  errors: number;
  points: number;
}
const emptyVStats = (): VStats => ({ kills: 0, aces: 0, blocks: 0, digs: 0, sets: 0, errors: 0, points: 0 });

export interface VAthlete {
  id: string;
  name: string;
  team: VTeam;
  isHuman: boolean;
  character: CharacterDefinition;
  factors: ReturnType<typeof attributeFactors>;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pose: AvatarPose;
  body: RapierRigidBody | null;
  /** Formation spot (own half). */
  home: THREE.Vector3;
  role: "setter" | "hitter" | "back";
  front: boolean;
  /** AI vertical jump. */
  airY: number;
  airVel: number;
  target: THREE.Vector3;
  hitCooldown: number;
  reaction: number;
  phase: number;
  ability: AbilityState<VolleyballAbilityDef> | null;
  abilityFlash: number;
  hotHand: number;
  /** UI: this athlete should play the ball now. */
  highlight: boolean;
  stats: VStats;
}

interface VBall {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  held: VAthlete | null;
  inPlay: boolean;
  /** Lateral wobble acceleration (Knuckle Float). */
  wobble: number;
  wobblePhase: number;
  special: "thunder" | "float" | "hot" | null;
  lastHitter: VAthlete | null;
  lastTeam: VTeam | null;
  touchTeam: VTeam | null;
  touches: number;
  lastWasBlock: boolean;
  hitId: number;
  /** Intended receiver of a pass/set. */
  intended: VAthlete | null;
  /** Kind of the last contact. */
  lastKind: "serve" | "pass" | "set" | "attack" | "spike" | "block" | "over" | null;
  restingTime: number;
}

interface VSkill {
  move: number;
  reaction: number;
  passError: number;
  serveError: number;
  spikeSpeed: [number, number];
  spikeError: number;
  shank: number;
  block: number;
}

const SKILL: Record<Difficulty, VSkill> = {
  easy: { move: 4.2, reaction: 0.42, passError: 1.3, serveError: 0.18, spikeSpeed: [11, 14], spikeError: 0.22, shank: 0.18, block: 0.15 },
  normal: { move: 5.0, reaction: 0.3, passError: 0.85, serveError: 0.1, spikeSpeed: [13, 17], spikeError: 0.14, shank: 0.1, block: 0.3 },
  hard: { move: 5.8, reaction: 0.2, passError: 0.5, serveError: 0.06, spikeSpeed: [15, 20], spikeError: 0.08, shank: 0.05, block: 0.45 },
};

export interface VSimConfig {
  modeId: VModeId;
  teamSize: number;
  difficulty: Difficulty;
  pointsToWin: number;
  netHeight: number;
  humanCharacterId: string;
  hallHeight: number;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _look = new THREE.Vector3();

export class VolleyballSim {
  readonly cfg: VSimConfig;
  readonly skill: VSkill;
  readonly athletes: VAthlete[] = [];
  readonly human: VAthlete;
  readonly netTop: number;
  ball: VBall;
  phase: VPhase = "countdown";
  phaseTimer = 3;
  time = 0;
  score: [number, number] = [0, 0];
  servingTeam: VTeam = 0;
  server: VAthlete;
  private serverIndex: [number, number] = [0, 0];
  private serveCharge = 0;
  private serveCharging = false;
  private humanCooldown = 0;
  /** Human asked for a set until this time. */
  callUntil = 0;
  /** Cached predicted path (for AI + landing marker). */
  path: THREE.Vector3[] = [];
  pathTimes: number[] = [];
  landing: THREE.Vector3 | null = null;
  private pathTimer = 0;
  private pathHit = -1;
  /** Player responsible for the next touch per team. */
  receiver: [VAthlete | null, VAthlete | null] = [null, null];
  private uiTimer = 0;
  private lastCountdown = -1;
  private rallyLength = 0;
  /** Spike practice */
  practice = { points: 0, streak: 0, best: 0, timeLeft: 60, kills: 0, attempts: 0 };
  private diveReachUntil = 0;
  private lastPointReason = "";

  constructor(cfg: VSimConfig) {
    this.cfg = cfg;
    this.skill = SKILL[cfg.difficulty];
    this.netTop = cfg.netHeight;
    getMatch().reset();
    const humanChar = CharacterRegistry.get(cfg.humanCharacterId);
    this.human = this.createAthlete("human", humanChar, 0, true);
    this.athletes.push(this.human);
    const others = roster.filter((c) => c.id !== humanChar.id);
    let k = 0;
    const take = () => others[k++ % others.length];
    if (cfg.modeId === "spike-practice") {
      this.athletes.push(this.createAthlete("t0-1", take(), 0, false));
      for (let i = 0; i < 2; i++) this.athletes.push(this.createAthlete(`t1-${i}`, take(), 1, false));
    } else {
      for (let i = 1; i < cfg.teamSize; i++) this.athletes.push(this.createAthlete(`t0-${i}`, take(), 0, false));
      for (let i = 0; i < cfg.teamSize; i++) this.athletes.push(this.createAthlete(`t1-${i}`, take(), 1, false));
    }
    this.assignFormation(0);
    this.assignFormation(1);
    for (const a of this.athletes) {
      a.pos.copy(a.home);
      a.yaw = a.team === 0 ? -Math.PI / 2 : Math.PI / 2;
    }
    this.ball = {
      pos: new THREE.Vector3(0, 1, 0),
      prev: new THREE.Vector3(0, 1, 0),
      vel: new THREE.Vector3(),
      held: null,
      inPlay: false,
      wobble: 0,
      wobblePhase: 0,
      special: null,
      lastHitter: null,
      lastTeam: null,
      touchTeam: null,
      touches: 0,
      lastWasBlock: false,
      hitId: 0,
      intended: null,
      lastKind: null,
      restingTime: 0,
    };
    this.server = this.human;
    const m = getMatch();
    m.patch({
      teamNames: VB_TEAM_NAMES,
      teamColors: VB_TEAM_COLORS,
      carryRule: "off",
      timed: cfg.modeId === "spike-practice",
      clock: cfg.modeId === "spike-practice" ? 60 : 0,
    });
    this.phase = "countdown";
    this.phaseTimer = 3;
    if (cfg.modeId === "spike-practice") this.setupPracticeRep();
    else this.setupServe(1);
  }

  // ---------------------------------------------------------------- setup
  private createAthlete(id: string, character: CharacterDefinition, team: VTeam, isHuman: boolean): VAthlete {
    const idx = roster.findIndex((c) => c.id === character.id);
    return {
      id,
      name: character.name,
      team,
      isHuman,
      character,
      factors: attributeFactors(character.attributes),
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0,
      pose: createPose(),
      body: null,
      home: new THREE.Vector3(),
      role: "back",
      front: false,
      airY: 0,
      airVel: 0,
      target: new THREE.Vector3(),
      hitCooldown: 0,
      reaction: 0,
      phase: Math.random() * 10,
      ability: isHuman ? new AbilityState(volleyballAbilityFor(character.abilities, Math.max(0, idx)), 0.6) : null,
      abilityFlash: 0,
      hotHand: 0,
      highlight: false,
      stats: emptyVStats(),
    };
  }

  side(team: VTeam) {
    return team === 0 ? -1 : 1;
  }

  team(t: VTeam) {
    return this.athletes.filter((a) => a.team === t);
  }

  /** Formation: front row near the net, back row deep. Works for 2–6 players. */
  private assignFormation(t: VTeam) {
    const s = this.side(t);
    const members = this.team(t);
    const n = members.length;
    const spots: Array<[number, number, "setter" | "hitter" | "back", boolean]> = [];
    if (this.cfg.modeId === "spike-practice") {
      if (t === 0) {
        spots.push([2.6, -1.6, "hitter", true], [1.0, 1.2, "setter", true]);
      } else {
        spots.push([6.5, -2.2, "back", false], [6.5, 2.2, "back", false]);
      }
    } else if (n <= 2) {
      spots.push([4.2, -2.0, "hitter", true], [4.8, 2.0, "setter", false]);
    } else if (n === 3) {
      spots.push([2.4, -2.4, "hitter", true], [1.4, 1.6, "setter", true], [6.4, 0, "back", false]);
    } else if (n === 4) {
      spots.push([2.2, -2.6, "hitter", true], [1.4, 1.8, "setter", true], [6.4, -2.0, "back", false], [6.4, 2.2, "back", false]);
    } else if (n === 5) {
      spots.push([2.0, -3.0, "hitter", true], [1.4, 1.8, "setter", true], [2.2, 0, "hitter", true], [6.4, -2.4, "back", false], [6.4, 2.4, "back", false]);
    } else {
      spots.push(
        [2.0, -3.0, "hitter", true],
        [2.0, 0, "hitter", true],
        [1.4, 3.0, "setter", true],
        [6.6, -3.0, "back", false],
        [6.9, 0, "back", false],
        [6.6, 3.0, "back", false],
      );
    }
    members.forEach((a, i) => {
      const sp = spots[i % spots.length];
      // Mirror z for team 1 so both sides look natural from their own view.
      a.home.set(s * sp[0], 0, (t === 0 ? 1 : -1) * sp[1]);
      a.role = sp[2];
      a.front = sp[3];
    });
  }

  // ---------------------------------------------------------------- phases
  private setupServe(team: VTeam) {
    const members = this.team(team);
    this.servingTeam = team;
    this.server = members[this.serverIndex[team] % members.length];
    const b = this.ball;
    b.inPlay = false;
    b.held = this.server;
    b.vel.set(0, 0, 0);
    b.wobble = 0;
    b.special = null;
    b.touches = 0;
    b.touchTeam = null;
    b.lastTeam = null;
    b.lastHitter = null;
    b.intended = null;
    b.lastKind = null;
    this.rallyLength = 0;
    this.receiver = [null, null];
    for (const a of this.athletes) {
      a.target.copy(a.home);
      a.airY = 0;
      a.airVel = 0;
      a.hotHand = 0;
      a.pos.copy(a.home);
      a.vel.set(0, 0, 0);
    }
    const s = this.side(team);
    const serveSpot = new THREE.Vector3(s * (VB_COURT.halfLength + 0.8), 0, (team === 0 ? 1 : -1) * rand(-1.5, 2.5));
    this.server.pos.copy(serveSpot);
    this.server.target.copy(serveSpot);
    this.placeHuman();
    const h = this.human;
    this.serveCharging = false;
    this.serveCharge = 0;
    if (this.phase !== "countdown") {
      this.phase = "serve";
      this.phaseTimer = h === this.server ? 99 : rand(1.2, 1.9);
    }
    if (h === this.server) getMatch().toast({ kind: "info", title: "Your serve", subtitle: "Hold Shoot for power · aim with the crosshair" });
  }

  /** Puts the player on their spot (serve line when serving). */
  placeHuman() {
    const h = this.human;
    const spot = h === this.server && this.cfg.modeId !== "spike-practice" ? this.server.pos.clone() : h.home.clone();
    playerRuntime.teleport(spot, h.team === 0 ? -Math.PI / 2 : Math.PI / 2);
    h.pos.copy(spot);
  }

  // ---------------------------------------------------------------- debug helpers
  private forceRally() {
    if (this.phase === "countdown") getMatch().patch({ countdown: 0, phase: "live" });
    this.phase = "rally";
    const b = this.ball;
    b.held = null;
    b.inPlay = false;
  }

  /** A teammate sets the ball to the player. */
  debugSetToHuman() {
    const h = this.human;
    const setter = this.team(h.team).find((a) => !a.isHuman);
    if (!setter) return;
    this.forceRally();
    const b = this.ball;
    const s = this.side(h.team);
    b.pos.set(s * 1.4, 2.4, setter.pos.z);
    b.prev.copy(b.pos);
    b.touchTeam = h.team;
    b.touches = 1;
    b.lastTeam = h.team;
    b.lastHitter = null;
    b.lastWasBlock = false;
    this.callUntil = this.time + 2;
    this.aiSet(setter);
  }

  /** The other team spikes straight at the player. */
  debugOpponentSpike(speed = 15) {
    const h = this.human;
    const ot = this.other(h.team);
    const atk = this.team(ot).find((a) => a.front) ?? this.team(ot)[0];
    if (!atk) return;
    this.forceRally();
    const b = this.ball;
    const os = this.side(ot);
    b.pos.set(os * 1.0, this.netTop + 0.9, clamp(h.pos.z + rand(-1, 1), -4, 4));
    b.prev.copy(b.pos);
    b.touchTeam = ot;
    b.touches = 2;
    b.lastTeam = ot;
    b.lastHitter = null;
    const to = new THREE.Vector3(h.pos.x + rand(-0.6, 0.6), BALL_R, h.pos.z + rand(-0.6, 0.6));
    const vel = this.driveVelocity(b.pos, to, speed);
    if (vel.y > 1.5) vel.y = 1.5;
    this.touch(atk, "spike", vel);
  }

  /** Free ball from the other side, easy to play. */
  debugFreeBall() {
    const h = this.human;
    const ot = this.other(h.team);
    const atk = this.team(ot)[0];
    this.forceRally();
    const b = this.ball;
    b.pos.set(this.side(ot) * 3, 2.2, 0);
    b.prev.copy(b.pos);
    b.touchTeam = ot;
    b.touches = 1;
    b.lastTeam = ot;
    b.lastHitter = null;
    this.touch(atk, "over", this.arcVelocity(b.pos, new THREE.Vector3(h.pos.x, 1.2, h.pos.z), 5.2));
  }

  /** Player serves next (match mode). */
  debugHumanServe() {
    if (this.cfg.modeId === "spike-practice") return;
    const h = this.human;
    this.serverIndex[h.team] = this.team(h.team).indexOf(h);
    if (this.phase === "countdown") getMatch().patch({ countdown: 0, phase: "live" });
    this.phase = "serve";
    this.setupServe(h.team);
  }

  endSoon() {
    if (this.cfg.modeId === "spike-practice") {
      this.practice.timeLeft = Math.min(this.practice.timeLeft, 3);
      return;
    }
    const t = this.cfg.pointsToWin;
    this.score = [t - 1, Math.max(0, t - 4)];
  }

  private pointTo(team: VTeam, reason: string, credit?: { a: VAthlete | null; stat: keyof VStats } | null) {
    if (this.phase !== "rally" && this.phase !== "serve") return;
    const b = this.ball;
    b.inPlay = false;
    this.phase = "point";
    this.phaseTimer = 2.2;
    this.lastPointReason = reason;
    if (credit?.a) credit.a.stats[credit.stat]++;
    for (const a of this.team(team)) a.stats.points++;
    const forHuman = team === this.human.team;
    AudioManager.whistle("short");
    if (this.cfg.modeId === "spike-practice") return;
    this.score[team]++;
    getMatch().toast({ kind: forHuman ? "goal" : "warning", title: forHuman ? `Point ${VB_TEAM_NAMES[team]}` : `Point ${VB_TEAM_NAMES[team]}`, subtitle: reason });
    AudioManager.applause(forHuman ? 0.7 : 0.3);
    if (forHuman && credit?.a?.isHuman && (credit.stat === "kills" || credit.stat === "aces" || credit.stat === "blocks")) {
      CameraEffects.impulse(0.22);
      if (getSettings().slowMotionGoals) CameraEffects.slowMotion(0.35, 0.7);
    }
    // Celebrate
    for (const a of this.team(team)) {
      if (!a.isHuman) {
        a.pose.action = "celebrate";
        a.pose.actionTime = rand(-0.3, 0);
      }
    }
    // Side-out rotates the serve within the team.
    if (team !== this.servingTeam) this.serverIndex[team]++;
    this.servingTeam = team;
    const target = this.cfg.pointsToWin;
    const [s0, s1] = this.score;
    if ((s0 >= target || s1 >= target) && Math.abs(s0 - s1) >= 2) {
      this.phase = "ended";
      this.phaseTimer = 2.5;
      AudioManager.whistle("long");
    }
  }

  // ---------------------------------------------------------------- frame
  update(dt: number, realDt = dt) {
    this.time += dt;
    this.humanCooldown = Math.max(0, this.humanCooldown - dt);
    this.syncHuman();
    this.updateAbilities(dt, realDt);

    switch (this.phase) {
      case "countdown": {
        this.phaseTimer -= dt;
        const s = Math.ceil(this.phaseTimer);
        if (s !== this.lastCountdown) {
          this.lastCountdown = s;
          getMatch().patch({ countdown: s, phase: "countdown" });
          if (s > 0 && s <= 3) AudioManager.ui_("tick");
        }
        if (this.phaseTimer <= 0) {
          getMatch().patch({ countdown: 0, phase: "live" });
          AudioManager.whistle("short");
          if (this.cfg.modeId === "spike-practice") this.phase = "rally";
          else {
            this.phase = "serve";
            this.phaseTimer = this.human === this.server ? 99 : rand(1.0, 1.6);
          }
        }
        break;
      }
      case "serve":
        break;
      case "rally":
        if (this.cfg.modeId === "spike-practice") this.updatePractice(dt);
        break;
      case "point":
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          if (this.cfg.modeId === "spike-practice") this.setupPracticeRep();
          else this.setupServe(this.servingTeam);
        }
        break;
      case "ended":
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0 && this.phaseTimer > -1) {
          this.phaseTimer = -5;
          this.finish();
        }
        break;
    }

    if (this.phase !== "countdown") this.humanInput(dt);
    if (!getDebug().aiFrozen) this.updateAI(dt);
    this.updateBall(dt);
    this.updatePrediction(dt);
    this.publish(dt);
  }

  private syncHuman() {
    const h = this.human;
    h.pos.copy(playerRuntime.position);
    h.vel.copy(playerRuntime.velocity);
    h.yaw = playerRuntime.yaw;
    playerRuntime.frozen = this.phase === "countdown" || (this.phase === "serve" && this.server === h);
    playerRuntime.speedMultiplier = 1;
  }

  // ---------------------------------------------------------------- ball physics
  /** Advances a ball state; shared by the live ball and the predictor. */
  private integrate(pos: THREE.Vector3, vel: THREE.Vector3, dt: number, wobble: number, phase: number) {
    vel.y -= G * dt;
    const sp = vel.length();
    vel.multiplyScalar(Math.max(0, 1 - DRAG * sp * dt));
    if (wobble > 0) {
      const lat = _w.set(-vel.z, 0, vel.x);
      const l = lat.length();
      if (l > 0.1) vel.addScaledVector(lat, (Math.sin(phase) * wobble * dt) / l);
    }
    pos.addScaledVector(vel, dt);
  }

  private updateBall(dt: number) {
    const b = this.ball;
    if (b.held) {
      if (b.held.isHuman) handPosition(b.pos, this.serveCharging ? this.serveCharge : 0);
      else b.pos.set(b.held.pos.x, b.held.pos.y + 1.15 + b.held.airY, b.held.pos.z).addScaledVector(_v.set(-Math.sin(b.held.yaw), 0, -Math.cos(b.held.yaw)), 0.35);
      b.prev.copy(b.pos);
      return;
    }
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      b.prev.copy(b.pos);
      b.wobblePhase += h * 7;
      this.integrate(b.pos, b.vel, h, b.wobble, b.wobblePhase);
      this.ballCollisions();
      if (!b.inPlay && b.pos.y <= BALL_R && b.vel.lengthSq() < 0.02) break;
    }
    // Magnet Dig: bend balls on our side toward the human's hands.
    if (b.inPlay && this.abilityActive(this.human, "magnet") && Math.sign(b.pos.x) === this.side(this.human.team)) {
      const hand = handPosition(_v, 0);
      const to = _w.copy(hand).sub(b.pos);
      const d = to.length();
      if (d < 3.2 && d > 0.05) b.vel.addScaledVector(to, ((1 - d / 3.2) * 26 * dt) / d);
    }
  }

  private ballCollisions() {
    const b = this.ball;
    const hall = this.cfg.hallHeight;
    // Net plane
    if (Math.sign(b.prev.x) !== Math.sign(b.pos.x) && b.prev.x !== 0) {
      const t = b.prev.x / (b.prev.x - b.pos.x);
      const y = b.prev.y + (b.pos.y - b.prev.y) * t;
      const z = b.prev.z + (b.pos.z - b.prev.z) * t;
      if (Math.abs(z) <= POST_Z) {
        if (y < this.netTop + BALL_R && y > this.netTop - NET_DEPTH && Math.abs(z) <= NET_HALF + 0.3) {
          // Into the net: falls back on the side it came from.
          const s = Math.sign(b.prev.x) || 1;
          b.pos.x = s * (BALL_R + 0.02);
          b.vel.set(-b.vel.x * 0.18, Math.min(b.vel.y, 0) * 0.3, b.vel.z * 0.5);
          b.wobble = 0;
          AudioManager.play("net", 0.6, b.pos);
          this.emitNetShake(z, y);
          return;
        }
        if (b.inPlay && y <= this.netTop - NET_DEPTH) {
          this.pointTo(this.other(b.lastTeam ?? this.servingTeam), "Under the net", { a: b.lastHitter, stat: "errors" });
        } else if (b.inPlay && Math.abs(z) > NET_HALF) {
          this.pointTo(this.other(b.lastTeam ?? this.servingTeam), "Outside the antenna", { a: b.lastHitter, stat: "errors" });
        }
      }
    }
    // Floor
    if (b.pos.y < BALL_R) {
      b.pos.y = BALL_R;
      const impact = -b.vel.y;
      if (b.inPlay) this.onLanding();
      b.vel.y = Math.abs(b.vel.y) * 0.55;
      b.vel.x *= 0.72;
      b.vel.z *= 0.72;
      if (impact > 1.2) AudioManager.play("bounce", clamp(impact / 9, 0.15, 1), b.pos);
    }
    // Ceiling
    if (b.pos.y > hall - BALL_R) {
      b.pos.y = hall - BALL_R;
      b.vel.y = -Math.abs(b.vel.y) * 0.5;
      if (b.inPlay) this.pointTo(this.other(b.lastTeam ?? this.servingTeam), "Hit the ceiling", { a: b.lastHitter, stat: "errors" });
    }
    // Hall walls (keep inside)
    const hx = 17.8;
    const hz = 9.8;
    if (Math.abs(b.pos.x) > hx) {
      b.pos.x = Math.sign(b.pos.x) * hx;
      b.vel.x *= -0.5;
    }
    if (Math.abs(b.pos.z) > hz) {
      b.pos.z = Math.sign(b.pos.z) * hz;
      b.vel.z *= -0.5;
    }
  }

  /** Net visuals subscribe to this. */
  netShake = { z: 0, y: 0, t: -10 };
  private emitNetShake(z: number, y: number) {
    this.netShake = { z, y, t: this.time };
  }

  private other(t: VTeam): VTeam {
    return t === 0 ? 1 : 0;
  }

  private onLanding() {
    const b = this.ball;
    const inCourt = Math.abs(b.pos.x) <= VB_COURT.halfLength + BALL_R && Math.abs(b.pos.z) <= VB_COURT.halfWidth + BALL_R;
    const sideTeam: VTeam = b.pos.x < 0 ? 0 : 1;
    if (this.cfg.modeId === "spike-practice") {
      this.practiceResult(inCourt && sideTeam === 1 && b.lastTeam === 0, inCourt ? (sideTeam === 1 ? "Kill!" : "Dropped") : "Out");
      return;
    }
    if (inCourt) {
      const winner = this.other(sideTeam);
      const ace = b.lastKind === "serve" && b.lastTeam === winner;
      const kill = b.lastTeam === winner && !ace;
      const blocked = b.lastKind === "block" && b.lastTeam === winner;
      this.pointTo(winner, blocked ? "Stuff block!" : ace ? "Ace!" : kill ? `${b.lastHitter?.name ?? ""} — kill` : "Ball down", {
        a: b.lastTeam === winner ? b.lastHitter : null,
        stat: blocked ? "blocks" : ace ? "aces" : "kills",
      });
    } else {
      const winner = this.other(b.lastTeam ?? sideTeam);
      this.pointTo(winner, "Out", { a: b.lastHitter, stat: "errors" });
    }
  }

  // ---------------------------------------------------------------- hits
  /**
   * Applies a contact. Handles the touch count, double touches and stats.
   * Returns false if the touch was a fault (point already awarded).
   */
  private touch(a: VAthlete, kind: NonNullable<VBall["lastKind"]>, vel: THREE.Vector3, opts: { intended?: VAthlete | null; special?: VBall["special"]; wobble?: number } = {}) {
    const b = this.ball;
    if (b.held && b.held !== a) return false;
    const block = kind === "block";
    if (!block && b.inPlay) {
      if (b.touchTeam !== a.team) {
        b.touchTeam = a.team;
        b.touches = 1;
      } else {
        b.touches++;
        if (b.lastHitter === a && !b.lastWasBlock) {
          this.pointTo(this.other(a.team), "Double touch", { a, stat: "errors" });
          return false;
        }
        if (b.touches > 3) {
          this.pointTo(this.other(a.team), "Four hits", { a, stat: "errors" });
          return false;
        }
      }
    } else if (block) {
      b.touchTeam = a.team;
      b.touches = 0;
    }
    if (!b.inPlay && kind === "serve") {
      b.touchTeam = a.team;
      b.touches = 0; // the receiving side starts its own count
    }
    // Dig credit: first touch after an opponent attack
    if (kind === "pass" && b.lastTeam !== null && b.lastTeam !== a.team && (b.lastKind === "spike" || b.lastKind === "attack" || b.lastKind === "serve")) a.stats.digs++;
    if (kind === "set") a.stats.sets++;
    b.held = null;
    b.inPlay = true;
    b.vel.copy(vel);
    b.lastHitter = a;
    b.lastTeam = a.team;
    b.lastKind = kind;
    b.lastWasBlock = block;
    b.intended = opts.intended ?? null;
    b.special = opts.special ?? null;
    b.wobble = opts.wobble ?? 0;
    b.wobblePhase = rand(0, 6);
    b.hitId++;
    this.pathTimer = 0;
    this.rallyLength++;
    a.hitCooldown = 0.35;
    a.pose.action = kind === "spike" || kind === "serve" || kind === "attack" ? "throw" : "catch";
    a.pose.actionTime = 0;
    const power = vel.length();
    AudioManager.play(kind === "spike" ? "impact" : "catch", clamp(power / 18, 0.3, 1), b.pos);
    if (kind === "spike" && a.isHuman) {
      CameraEffects.impulse(0.18 + (b.special === "thunder" ? 0.25 : 0));
      CameraEffects.kickFov(b.special === "thunder" ? 6 : 3);
    }
    return true;
  }

  /** Velocity that goes from `from` to `to` peaking at height `apex`. */
  arcVelocity(from: THREE.Vector3, to: THREE.Vector3, apex: number, out = new THREE.Vector3()) {
    const top = Math.max(apex, from.y + 0.2, to.y + 0.2);
    const vy = Math.sqrt(2 * G * (top - from.y));
    const tUp = vy / G;
    const tDown = Math.sqrt((2 * (top - to.y)) / G);
    const T = tUp + tDown;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    // Light drag: a touch more horizontal speed.
    return out.set((dx / T) * 1.04, vy * 1.01, (dz / T) * 1.04);
  }

  /** Straight-ish attack: reach `to` with horizontal speed `speed`. */
  driveVelocity(from: THREE.Vector3, to: THREE.Vector3, speed: number, out = new THREE.Vector3()) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.max(0.01, Math.hypot(dx, dz));
    const t = dist / speed;
    const vy = (to.y - from.y + 0.5 * G * t * t) / t;
    return out.set((dx / dist) * speed * 1.03, vy, (dz / dist) * speed * 1.03);
  }

  /**
   * Spike velocity toward `target` that still clears the tape: if the line is
   * too steep the target is pushed deeper (a light assist — spiking into the
   * net from 1 m off it feels bad, not "realistic").
   */
  spikeVelocity(from: THREE.Vector3, target: THREE.Vector3, speed: number) {
    const to = target.clone();
    const dir = Math.sign(to.x - from.x) || 1;
    let vel = this.driveVelocity(from, to, speed);
    for (let i = 0; i < 12; i++) {
      if (vel.y > 1.5) vel.y = 1.5;
      if (Math.sign(from.x) === Math.sign(to.x) || Math.abs(vel.x) < 0.5) break;
      const tc = Math.abs(from.x) / Math.abs(vel.x);
      const y = from.y + vel.y * tc - 0.5 * G * tc * tc;
      if (y > this.netTop + 0.12) break;
      to.x += dir * 0.6;
      if (Math.abs(to.x) > VB_COURT.halfLength - 0.3) {
        // Can't clear at this speed: slow it down a little instead.
        to.x = dir * (VB_COURT.halfLength - 0.3);
        speed *= 0.9;
      }
      vel = this.driveVelocity(from, to, speed);
    }
    return vel;
  }

  // ---------------------------------------------------------------- human
  private humanReach() {
    let r = 1.0;
    if (this.abilityActive(this.human, "magnet")) r = 2.0;
    if (this.time < this.diveReachUntil) r = Math.max(r, 1.7);
    return r;
  }

  /** Distance from the ball to the human's contact zone (vertical segment in front of the body). */
  private humanContactDistance() {
    const h = this.human;
    const b = this.ball;
    lookDirection(_look);
    const fx = _look.x;
    const fz = _look.z;
    const fl = Math.hypot(fx, fz) || 1;
    const cx = h.pos.x + (fx / fl) * 0.3;
    const cz = h.pos.z + (fz / fl) * 0.3;
    const lo = h.pos.y + 0.35;
    const hi = h.pos.y + playerRuntime.eyeHeight + 0.6;
    const cy = clamp(b.pos.y, lo, hi);
    return Math.hypot(b.pos.x - cx, b.pos.y - cy, b.pos.z - cz);
  }

  private humanCanHit() {
    const b = this.ball;
    if (!b.inPlay || b.held || this.humanCooldown > 0 || this.phase !== "rally") return false;
    if (b.lastHitter === this.human && b.lastKind !== "block" && b.touchTeam === this.human.team) return false;
    if (b.pos.x * this.side(this.human.team) < -0.35) return false; // over on their side
    return this.humanContactDistance() <= this.humanReach();
  }

  private isSpikeable() {
    const b = this.ball;
    return !playerRuntime.grounded && b.pos.y > this.netTop + 0.05 && Math.abs(b.pos.x) < 4.5;
  }

  /** Where the crosshair points on the opponent's floor (clamped into a sensible zone). */
  private aimPoint(out: THREE.Vector3, eye: THREE.Vector3) {
    lookDirection(_look);
    const s = this.side(this.other(this.human.team));
    let t = _look.y < -0.02 ? -(eye.y - BALL_R) / _look.y : 1e9;
    out.copy(eye).addScaledVector(_look, Math.min(t, 40));
    if (t > 40 || out.x * s < 0.5) {
      // Looking up / short: project along the view yaw to a depth from the pitch.
      const fl = Math.hypot(_look.x, _look.z) || 1;
      const depth = clamp(4 + _look.y * 10, 2, 8);
      const toNet = Math.abs(eye.x);
      t = (toNet + depth) / Math.max(0.2, Math.abs(_look.x / fl));
      out.set(eye.x + (_look.x / fl) * t, 0, eye.z + (_look.z / fl) * t);
    }
    out.y = BALL_R;
    return out;
  }

  private humanInput(dt: number) {
    const h = this.human;
    const b = this.ball;
    const live = this.phase === "rally" || this.phase === "serve";
    if (!live) return;

    // ---- Serve
    if (this.phase === "serve" && this.server === h && b.held === h) {
      if (InputManager.wasPressed("primary")) {
        this.serveCharging = true;
        this.serveCharge = 0;
      }
      if (this.serveCharging) {
        this.serveCharge = Math.min(1, this.serveCharge + dt / 0.9);
        if (InputManager.wasReleased("primary") || !InputManager.isDown("primary")) this.humanServe();
      }
      return;
    }

    // ---- Block (automatic while airborne at the net)
    if (b.inPlay && !playerRuntime.grounded) this.tryBlock(h);

    const canHit = this.humanCanHit();
    if (InputManager.wasPressed("primary") && canHit) {
      this.humanAttack();
      return;
    }
    if (InputManager.wasPressed("pass")) {
      if (canHit) this.humanPass();
      else if (b.touchTeam === h.team || b.lastTeam === h.team || this.cfg.modeId === "spike-practice") {
        this.callUntil = this.time + 2.5;
        AudioManager.ui_("select");
        getMatch().toast({ kind: "info", title: "Set me!" });
      }
    }
  }

  private humanServe() {
    const h = this.human;
    const charge = this.serveCharge;
    this.serveCharging = false;
    this.serveCharge = 0;
    const from = handPosition(new THREE.Vector3(), 0.6);
    from.y += 0.35;
    const target = this.aimPoint(new THREE.Vector3(), new THREE.Vector3(h.pos.x, h.pos.y + playerRuntime.eyeHeight, h.pos.z));
    // Keep serves roughly in play range; the player still aims.
    target.x = clamp(target.x, 0.5, VB_COURT.halfLength + 2.5);
    const ab = h.ability;
    let special: VBall["special"] = null;
    let wobble = 0;
    // Power → flatter, faster serve (riskier at the net).
    let hs = THREE.MathUtils.lerp(10.5, 17.5, Math.pow(charge, 1.2)) * h.factors.shooting;
    if (ab?.armed && ab.def.id === "thunder") {
      hs *= 1.4;
      special = "thunder";
      this.consumeArmed(h);
    } else if (ab?.armed && ab.def.id === "float") {
      special = "float";
      wobble = 5;
      this.consumeArmed(h);
    }
    const vel = this.driveVelocity(from, target, hs);
    // Always give at least a gentle arc so slow serves clear the net.
    const minVy = charge < 0.4 ? 5.2 : 0;
    if (vel.y < minVy) {
      const arc = this.arcVelocity(from, target, this.netTop + 2.4);
      vel.copy(arc);
    }
    b_pos_copy(this.ball, from);
    this.touch(h, "serve", vel, { special, wobble });
    this.phase = "rally";
    this.humanCooldown = 0.3;
    CameraEffects.impulse(0.06 + charge * 0.1);
  }

  private humanAttack() {
    const h = this.human;
    const b = this.ball;
    const eye = new THREE.Vector3(h.pos.x, h.pos.y + playerRuntime.eyeHeight, h.pos.z);
    const target = this.aimPoint(new THREE.Vector3(), eye);
    const spike = this.isSpikeable();
    const ab = h.ability;
    let special: VBall["special"] = null;
    let wobble = 0;
    let vel: THREE.Vector3;
    if (spike) {
      let sp = rand(16, 19) * h.factors.shooting;
      if (h.hotHand > 0) {
        sp *= 1.2;
        special = "hot";
        h.hotHand = 0;
      }
      if (ab?.armed && ab.def.id === "thunder") {
        sp *= 1.45;
        special = "thunder";
        this.consumeArmed(h);
      } else if (ab?.armed && ab.def.id === "float") {
        special = "float";
        wobble = 4;
        this.consumeArmed(h);
      }
      vel = this.spikeVelocity(b.pos, target, sp);
      this.touch(h, "spike", vel, { special, wobble });
      if (this.cfg.modeId === "spike-practice") this.practice.attempts++;
    } else {
      // Controlled shot over the net.
      const apex = Math.max(this.netTop + 1.3, b.pos.y + 0.9);
      vel = this.arcVelocity(b.pos, target, apex);
      if (ab?.armed && ab.def.id === "float") {
        special = "float";
        wobble = 3.5;
        this.consumeArmed(h);
      }
      this.touch(h, "attack", vel, { special, wobble });
    }
    this.humanCooldown = 0.3;
  }

  private humanPass() {
    const h = this.human;
    const b = this.ball;
    const nextTouch = b.touchTeam === h.team ? b.touches + 1 : 1;
    const perfect = this.abilityActive(h, "magnet") || this.abilityActive(h, "perfectset");
    if (nextTouch >= 3 && this.cfg.modeId !== "spike-practice") {
      // Third contact: it has to go over — a safe free ball to the aim point.
      const eye = new THREE.Vector3(h.pos.x, h.pos.y + playerRuntime.eyeHeight, h.pos.z);
      const target = this.aimPoint(new THREE.Vector3(), eye);
      target.x = clamp(target.x * this.side(this.other(h.team)), 2, 8) * this.side(this.other(h.team));
      target.z = clamp(target.z, -4, 4);
      this.touch(h, "over", this.arcVelocity(b.pos, target, Math.max(this.netTop + 2, b.pos.y + 1.2)));
      this.humanCooldown = 0.3;
      return;
    }
    const mate = this.pickTeammate(h);
    const s = this.side(h.team);
    const err = perfect ? 0 : 0.35;
    let to: THREE.Vector3;
    let apex: number;
    let kind: "pass" | "set" = "pass";
    if (mate) {
      if (nextTouch === 2) {
        // Set: to the attacker's hitting spot near the net.
        kind = "set";
        to = new THREE.Vector3(s * 1.1, 2.6, clamp(mate.pos.z, -3.8, 3.8));
        apex = 4.4;
        if (this.abilityActive(h, "perfectset")) mate.hotHand = 6;
      } else {
        to = new THREE.Vector3(s * clamp(Math.abs(mate.pos.x), 1.2, 3.5), 2.4, clamp(mate.pos.z, -4, 4));
        apex = 4.0;
      }
    } else {
      to = new THREE.Vector3(s * 1.6, 2.4, 0);
      apex = 4.2;
    }
    to.x += rand(-err, err);
    to.z += rand(-err, err);
    this.touch(h, kind, this.arcVelocity(b.pos, to, Math.max(apex, b.pos.y + 1.2)), { intended: mate });
    if (mate) {
      mate.target.set(to.x, 0, to.z);
      this.receiver[h.team] = mate;
    }
    this.humanCooldown = 0.3;
  }

  private pickTeammate(h: VAthlete) {
    lookDirection(_look);
    const fl = Math.hypot(_look.x, _look.z) || 1;
    let best: VAthlete | null = null;
    let bestScore = -Infinity;
    for (const m of this.team(h.team)) {
      if (m === h) continue;
      const to = _v.copy(m.pos).sub(h.pos).setY(0);
      const d = to.length();
      if (d < 0.5) continue;
      const dot = (to.x * _look.x + to.z * _look.z) / (d * fl);
      const score = dot * 3 - d * 0.1 + (m.role === "setter" ? 0.8 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  private tryBlock(a: VAthlete) {
    const b = this.ball;
    if (!b.inPlay || b.lastTeam === a.team || b.lastTeam === null) return;
    if (b.lastKind !== "spike" && b.lastKind !== "attack") return;
    if (b.special === "thunder" || b.special === "hot") return; // unblockable
    const s = this.side(a.team);
    if (Math.abs(a.pos.x) > 1.3 || b.pos.x * s < -0.6 || b.pos.x * s > 0.6) return;
    const wall = this.abilityActive(a, "wall");
    const handsY = a.isHuman ? a.pos.y + playerRuntime.eyeHeight + 0.45 : a.pos.y + 2.25 * (a.character.appearance.height / 1.75) + a.airY;
    if (b.pos.y < this.netTop - 0.1) return;
    const reach = wall ? 1.9 : a.isHuman ? 0.75 : 0.6;
    const dz = Math.abs(b.pos.z - a.pos.z);
    const dy = b.pos.y - handsY;
    if (dz > reach || dy > (wall ? 0.9 : 0.35) || dy < -0.9) return;
    if (!a.isHuman && Math.random() > this.skill.block) {
      a.hitCooldown = 1; // missed the timing
      return;
    }
    const other = this.side(this.other(a.team));
    const vel = wall
      ? new THREE.Vector3(other * 1.2, -7, rand(-0.6, 0.6))
      : new THREE.Vector3(other * Math.max(2, Math.abs(b.vel.x) * 0.35), -Math.abs(b.vel.y) * 0.4 - 2, b.vel.z * 0.3 + rand(-1, 1));
    b.pos.x = other * 0.2;
    this.touch(a, "block", vel);
    a.stats.blocks += 0; // counted when it lands (stuff block)
    AudioManager.play("impact", 0.8, b.pos);
    if (a.isHuman) {
      CameraEffects.impulse(0.3);
      getMatch().toast({ kind: "streak", title: "BLOCK!" });
    }
  }

  // ---------------------------------------------------------------- abilities
  abilityActive(a: VAthlete, id: VolleyballAbilityId) {
    return !!a.ability && a.ability.def.id === id && a.ability.active;
  }

  private consumeArmed(a: VAthlete) {
    const s = a.ability;
    if (!s) return;
    s.armed = false;
    s.left = 0;
  }

  private updateAbilities(dt: number, realDt: number) {
    for (const a of this.athletes) {
      a.abilityFlash = Math.max(0, a.abilityFlash - realDt * 1.6);
      a.hotHand = Math.max(0, a.hotHand - dt);
      a.hitCooldown = Math.max(0, a.hitCooldown - dt);
    }
    const h = this.human;
    const s = h.ability;
    if (!s) return;
    const live = this.phase === "rally" || this.phase === "serve";
    if (s.left > 0) {
      s.left = Math.max(0, s.left - (s.def.id === "focus" ? realDt : dt));
      if (s.def.id === "skyspike" && !playerRuntime.grounded && this.ball.inPlay) CameraEffects.forceSlow(0.5, 0.15);
      if (s.def.id === "skyspike" && playerRuntime.grounded && s.def.duration - s.left > 0.3) s.left = 0;
      if (s.left === 0) {
        s.armed = false;
        if (s.def.id === "skyspike") playerRuntime.gravityScale = 1;
        if (s.def.id === "focus") {
          playerRuntime.timeImmune = false;
          CameraEffects.forceSlow(1, 0);
        }
      }
    } else if (live) {
      const before = s.charge;
      s.charge = Math.min(1, s.charge + dt / s.def.cooldown);
      if (getDebug().autoCharge) s.charge = 1;
      if (before < 1 && s.charge >= 1) {
        AudioManager.play("chime", 0.8, undefined, 4);
        getMatch().toast({ kind: "achievement", title: `${s.def.name} ready`, subtitle: "Press the ability key" });
      }
    }
    if (live && InputManager.wasPressed("ability")) {
      if (s.ready) this.activate(h);
      else AudioManager.ui_("back");
    }
  }

  activate(a: VAthlete) {
    const s = a.ability;
    if (!s || !s.ready) return;
    s.charge = 0;
    s.armed = s.def.kind === "armed";
    s.left = s.def.kind === "instant" ? 0 : s.def.duration;
    a.abilityFlash = 1;
    AudioManager.play("impact", 0.55);
    CameraEffects.kickFov(5);
    CameraEffects.impulse(0.12);
    getMatch().toast({ kind: "streak", title: s.def.name, subtitle: s.def.tagline });
    switch (s.def.id) {
      case "skyspike":
        playerRuntime.launch = 7.4 * Math.sqrt(a.factors.jumping);
        playerRuntime.gravityScale = 0.42;
        break;
      case "focus":
        CameraEffects.forceSlow(0.33, s.def.duration);
        playerRuntime.timeImmune = true;
        break;
      case "dive": {
        const s2 = this.side(a.team);
        let dir: THREE.Vector3;
        let dist = 4.5;
        if (this.landing && Math.sign(this.landing.x) === s2) {
          dir = _v.set(this.landing.x - a.pos.x, 0, this.landing.z - a.pos.z);
          dist = clamp(dir.length(), 1, 7);
          dir.normalize();
        } else {
          lookDirection(_look);
          dir = _v.set(_look.x, 0, _look.z).normalize();
        }
        const speed = dist / 0.25;
        playerRuntime.dash.set(dir.x * speed, 0.25, dir.z * speed);
        this.diveReachUntil = this.time + 1.1;
        CameraEffects.kickFov(10);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- prediction
  private updatePrediction(dt: number) {
    const b = this.ball;
    this.pathTimer -= dt;
    if (b.held || !b.inPlay) {
      this.path = [];
      this.landing = null;
      return;
    }
    if (this.pathTimer > 0 && this.pathHit === b.hitId) return;
    this.pathTimer = 0.1;
    this.pathHit = b.hitId;
    const p = b.pos.clone();
    const v = b.vel.clone();
    const pts: THREE.Vector3[] = [];
    const times: number[] = [];
    const step = 1 / 60;
    let t = 0;
    this.landing = null;
    // The AI reads the ball without the wobble (that's what fools them).
    for (let i = 0; i < 300; i++) {
      const prevX = p.x;
      this.integrate(p, v, step, 0, 0);
      t += step;
      if (Math.sign(prevX) !== Math.sign(p.x)) {
        const y = p.y;
        if (y < this.netTop + BALL_R && y > this.netTop - NET_DEPTH && Math.abs(p.z) < NET_HALF + 0.3) {
          p.x = Math.sign(prevX) * 0.15;
          v.set(-v.x * 0.18, Math.min(v.y, 0) * 0.3, v.z * 0.5);
        }
      }
      if (i % 2 === 0) {
        pts.push(p.clone());
        times.push(t);
      }
      if (p.y <= BALL_R) {
        this.landing = p.clone().setY(0);
        break;
      }
    }
    this.path = pts;
    this.pathTimes = times;
    this.assignReceivers();
  }

  /** First point (and time) where the predicted path is at or below `height` while descending on `team`'s side. */
  contactPoint(team: VTeam, height: number): { p: THREE.Vector3; t: number } | null {
    const s = this.side(team);
    for (let i = 1; i < this.path.length; i++) {
      const p = this.path[i];
      const prev = this.path[i - 1];
      if (p.x * s < 0.3) continue;
      if (p.y <= height && prev.y > p.y) return { p, t: this.pathTimes[i] };
    }
    if (this.landing && this.landing.x * s > 0) return { p: this.landing, t: this.pathTimes[this.pathTimes.length - 1] ?? 1 };
    return null;
  }

  private assignReceivers() {
    const b = this.ball;
    for (const t of [0, 1] as VTeam[]) {
      const intended = b.intended && b.intended.team === t ? b.intended : null;
      if (intended && b.lastTeam === t) {
        this.receiver[t] = intended;
        continue;
      }
      const nextTouch = b.touchTeam === t ? b.touches + 1 : 1;
      if (b.lastTeam === t && b.touchTeam === t && nextTouch > 3) {
        this.receiver[t] = null;
        continue;
      }
      const cp = this.contactPoint(t, 1.1);
      if (!cp) {
        this.receiver[t] = null;
        continue;
      }
      let best: VAthlete | null = null;
      let bestScore = Infinity;
      for (const a of this.team(t)) {
        if (b.lastHitter === a && b.touchTeam === t && !b.lastWasBlock) continue; // can't touch twice
        const d = Math.hypot(a.pos.x - cp.p.x, a.pos.z - cp.p.z);
        const score = a.isHuman ? d - 0.9 : d; // the human gets balls in their zone
        if (score < bestScore) {
          bestScore = score;
          best = a;
        }
      }
      this.receiver[t] = best;
    }
    for (const a of this.athletes) a.highlight = this.receiver[a.team] === a && this.ball.inPlay;
  }

  // ---------------------------------------------------------------- AI
  private updateAI(dt: number) {
    const b = this.ball;
    for (const a of this.athletes) {
      if (a.isHuman) continue;
      // Vertical jump
      if (a.airY > 0 || a.airVel > 0) {
        a.airY += a.airVel * dt;
        a.airVel -= G * 1.25 * dt;
        if (a.airY <= 0) {
          a.airY = 0;
          a.airVel = 0;
        }
      }
      this.aiDecide(a, dt);
      this.aiMove(a, dt);
      // Contact
      if (b.inPlay && !b.held && a.hitCooldown === 0 && (this.phase === "rally")) this.aiTryHit(a);
      if (b.inPlay && a.airY > 0.15) this.tryBlock(a);
    }
    // AI server
    if (this.phase === "serve" && this.server !== this.human && b.held === this.server) {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.aiServe(this.server);
    }
  }

  private aiDecide(a: VAthlete, dt: number) {
    const b = this.ball;
    const s = this.side(a.team);
    if (this.phase === "serve" || this.phase === "countdown") {
      if (this.server !== a) a.target.copy(a.home);
      return;
    }
    if (this.phase !== "rally") {
      a.target.copy(a.home);
      return;
    }
    const recv = this.receiver[a.team];
    const ourBall = b.touchTeam === a.team && b.lastTeam === a.team;
    if (recv === a) {
      // Move to the contact point at a comfortable height.
      const intendedHigh = b.intended === a && (b.lastKind === "set");
      const h = intendedHigh ? 2.7 : b.intended === a ? 2.2 : 1.1;
      const cp = this.contactPoint(a.team, h);
      if (cp) {
        a.target.set(cp.p.x, 0, cp.p.z);
        // Stand slightly behind the ball, facing the net.
        a.target.x += s * 0.25;
      }
      // Attacker approach: jump timing for a set ball.
      if (intendedHigh && a.airY === 0 && cp) {
        const tArrive = this.timeUntilHeight(2.9 * (a.character.appearance.height / 1.75));
        if (tArrive !== null && tArrive < 0.38 && tArrive > 0.2) {
          a.airVel = 3.9 * Math.sqrt(a.factors.jumping);
          a.pose.action = "jump";
          a.pose.actionTime = 0;
        }
      }
      return;
    }
    // Blockers: front row on defence moves to the net in front of the attacker.
    const attacking = b.lastTeam !== null && b.lastTeam !== a.team;
    const theirSet = attacking && b.lastKind === "set" && b.intended;
    if (a.front && theirSet && this.cfg.modeId !== "spike-practice") {
      const atk = b.intended!;
      const blockers = this.team(a.team).filter((m) => m.front && !m.isHuman);
      blockers.sort((m1, m2) => Math.abs(m1.pos.z - atk.pos.z) - Math.abs(m2.pos.z - atk.pos.z));
      if (blockers[0] === a) {
        a.target.set(s * 0.55, 0, clamp(atk.pos.z, -4, 4));
        if (a.airY === 0 && atk.airY > 0.25 && Math.abs(a.pos.x) < 1.2) {
          a.airVel = 3.6;
          a.pose.action = "jump";
          a.pose.actionTime = 0;
        }
        return;
      }
    }
    // Hitters get ready to attack when we have the ball.
    if (ourBall && a.role === "hitter") {
      a.target.set(s * 3.2, 0, a.home.z);
      return;
    }
    if (ourBall && a.role === "setter") {
      a.target.set(s * 1.2, 0, 0.6 * (a.team === 0 ? 1 : -1));
      return;
    }
    // Defence: shade toward the predicted landing.
    a.target.copy(a.home);
    if (this.landing && Math.sign(this.landing.x) === s) a.target.lerp(_v.copy(this.landing).setY(0), 0.25);
    void dt;
  }

  private timeUntilHeight(height: number) {
    for (let i = 1; i < this.path.length; i++) {
      if (this.path[i].y <= height && this.path[i - 1].y > this.path[i].y) return this.pathTimes[i];
    }
    return null;
  }

  private aiMove(a: VAthlete, dt: number) {
    const s = this.side(a.team);
    if (a.airY > 0) {
      a.pos.addScaledVector(a.vel, dt * 0.6);
    } else {
      const to = _v.copy(a.target).sub(a.pos).setY(0);
      const d = to.length();
      const max = (d > 0.05 ? Math.min(this.skill.move * a.factors.speed, d * 4) : 0) * (this.phase === "point" ? 0.4 : 1);
      if (d > 1e-4) to.multiplyScalar(max / d);
      // Separation
      for (const o of this.athletes) {
        if (o === a || o.team !== a.team) continue;
        const dx = a.pos.x - o.pos.x;
        const dz = a.pos.z - o.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.7 && d2 > 1e-5) {
          const dd = Math.sqrt(d2);
          to.x += (dx / dd) * 2.5;
          to.z += (dz / dd) * 2.5;
        }
      }
      const acc = 18 * dt;
      _w.set(to.x - a.vel.x, 0, to.z - a.vel.z);
      const l = _w.length();
      if (l > acc) _w.multiplyScalar(acc / l);
      a.vel.add(_w);
      a.pos.addScaledVector(a.vel, dt);
    }
    // Stay on own side (server may stand behind the end line).
    a.pos.x = s * clamp(a.pos.x * s, 0.35, VB_COURT.halfLength + 1.5);
    a.pos.z = clamp(a.pos.z, -8.5, 8.5);
    const speed = Math.hypot(a.vel.x, a.vel.z);
    const faceYaw = yawTowards(a.pos, this.ball.pos);
    a.yaw += angleDiff(faceYaw, a.yaw) * Math.min(1, dt * 8);
    a.pose.speed = a.airY > 0 ? 0 : speed;
    if ((a.pose.action === "throw" || a.pose.action === "catch") && a.pose.actionTime > 0.5) a.pose.action = "idle";
    if (a.pose.action === "jump" && a.airY === 0 && a.pose.actionTime > 0.3) a.pose.action = "idle";
    if (a.pose.action === "celebrate" && this.phase !== "point") a.pose.action = "idle";
    a.pose.actionTime += dt;
    a.body?.setNextKinematicTranslation({ x: a.pos.x, y: a.pos.y, z: a.pos.z });
    if (speed > 2 && Math.random() < dt * speed * 0.8 && a.pos.distanceToSquared(this.human.pos) < 100) AudioManager.footstep(a.pos, 0.15);
  }

  private aiReach(a: VAthlete) {
    const b = this.ball;
    const sc = a.character.appearance.height / 1.75;
    const top = a.pos.y + 2.3 * sc + a.airY + 0.3;
    const bottom = a.pos.y + 0.3;
    if (b.pos.y > top || b.pos.y < bottom) return false;
    const r = this.receiver[a.team] === a ? 1.05 : 0.7;
    return Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) <= r;
  }

  private aiTryHit(a: VAthlete) {
    const b = this.ball;
    const s = this.side(a.team);
    if (b.pos.x * s < 0.05) return;
    if (b.lastHitter === a && b.touchTeam === a.team && !b.lastWasBlock) return;
    if (b.lastTeam === a.team && b.lastKind === "block" && b.lastHitter === a) return;
    // Only the assigned player plays the ball (others can still save a ball right on them).
    const assigned = this.receiver[a.team] === a;
    if (!assigned && b.pos.y > 1.6) return;
    if (!this.aiReach(a)) return;
    // Wait for a comfortable height while the ball is still dropping toward us.
    const intendedHigh = b.intended === a && b.lastKind === "set";
    if (b.vel.y > 0 && b.pos.y < 2.0 && !intendedHigh) return;
    if (intendedHigh && a.airY < 0.2 && b.pos.y > 2.6) return;

    const nextTouch = b.touchTeam === a.team ? b.touches + 1 : 1;
    const opp = this.other(a.team);
    const os = this.side(opp);

    // Practice: defenders just dig the ball up → rep over.
    if (this.cfg.modeId === "spike-practice" && a.team === 1) {
      this.touch(a, "pass", new THREE.Vector3(-os * 0.5, 5, rand(-1, 1)));
      this.practiceResult(false, "Dug!");
      return;
    }

    // Receiving an opponent's Thunder / Float ball: shank chance.
    let shank = this.skill.shank;
    if (b.special === "thunder") shank += 0.5;
    if (b.special === "float") shank += 0.35;
    if (b.lastTeam === opp && Math.random() < shank) {
      const wild = new THREE.Vector3(rand(-4, 4) + s * 2, rand(2, 6), rand(-5, 5));
      this.touch(a, "pass", wild);
      return;
    }

    if (nextTouch >= 3 || (b.lastTeam === opp && b.pos.y > 2.6 && Math.abs(b.pos.x) < 2 && a.airY > 0.2)) {
      this.aiAttack(a);
      return;
    }
    if (nextTouch === 2) {
      this.aiSet(a);
      return;
    }
    // First touch: pass to the setter spot (or the human setter if they're the setter).
    const setter = this.team(a.team).find((m) => m.role === "setter" && m !== a) ?? this.team(a.team).find((m) => m !== a) ?? null;
    const spot = new THREE.Vector3(s * 1.5, 2.3, setter ? clamp(setter.home.z, -3, 3) : 0);
    const e = this.skill.passError;
    spot.x += rand(-e, e) * 0.6;
    spot.z += rand(-e, e);
    this.touch(a, "pass", this.arcVelocity(b.pos, spot, Math.max(4, b.pos.y + 1.3)), { intended: setter });
  }

  private aiSet(a: VAthlete) {
    const b = this.ball;
    const s = this.side(a.team);
    const mates = this.team(a.team).filter((m) => m !== a);
    const h = this.human;
    // Feed the human: they asked, or they're in a hitting spot near the net.
    let attacker: VAthlete | null = null;
    const humanMate = h.team === a.team && h !== a;
    const humanClose = Math.abs(h.pos.x) < 5.5 && Math.abs(h.pos.z) < 5.5;
    if (humanMate && humanClose && (this.callUntil > this.time || Math.random() < 0.6)) attacker = h;
    if (!attacker) {
      const ai = mates.filter((m) => !m.isHuman);
      const hitters = ai.filter((m) => m.role === "hitter" || m.front);
      const pool = hitters.length ? hitters : ai;
      attacker = pool[Math.floor(Math.random() * pool.length)] ?? (humanMate && humanClose ? h : null);
    }
    if (!attacker) return this.aiAttack(a);
    const perfect = attacker.isHuman && (this.abilityActive(h, "perfectset") || this.callUntil > this.time);
    const e = perfect ? 0.1 : this.skill.passError * 0.5;
    const z = clamp(attacker.isHuman ? attacker.pos.z : attacker.pos.z, -3.6, 3.6);
    const spot = new THREE.Vector3(s * (attacker.isHuman ? clamp(Math.abs(attacker.pos.x) * 0.6, 0.8, 1.6) : 1.0), 2.7, z);
    spot.x += rand(-e, e) * 0.5;
    spot.z += rand(-e, e);
    if (attacker.isHuman) {
      this.callUntil = 0;
      if (this.abilityActive(h, "perfectset")) h.hotHand = 6;
    }
    this.touch(a, "set", this.arcVelocity(b.pos, spot, 4.6), { intended: attacker });
    if (!attacker.isHuman) attacker.target.set(spot.x + s * 0.3, 0, spot.z);
  }

  private aiAttack(a: VAthlete) {
    const b = this.ball;
    const opp = this.other(a.team);
    const os = this.side(opp);
    // Aim at open floor: farthest from the nearest opponent among a few candidates.
    let best = new THREE.Vector3(os * 6, BALL_R, 0);
    let bestScore = -1;
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Vector3(os * rand(2, 8.3), BALL_R, rand(-4.1, 4.1));
      let nearest = 99;
      for (const o of this.team(opp)) nearest = Math.min(nearest, Math.hypot(o.pos.x - c.x, o.pos.z - c.z));
      if (nearest > bestScore) {
        bestScore = nearest;
        best = c;
      }
    }
    const canSpike = a.airY > 0.2 && b.pos.y > this.netTop && Math.abs(b.pos.x) < 4;
    const hot = a.hotHand > 0;
    if (canSpike) {
      const err = hot ? 0 : this.skill.spikeError;
      if (Math.random() < err) {
        // Error: long or into the net.
        best.x += os * rand(1.5, 3);
        best.z += rand(-2, 2);
      }
      let sp = rand(this.skill.spikeSpeed[0], this.skill.spikeSpeed[1]) * a.factors.shooting;
      if (hot) sp *= 1.25;
      const vel = Math.random() < this.skill.spikeError * 0.5 ? this.driveVelocity(b.pos, best, sp) : this.spikeVelocity(b.pos, best, sp);
      if (vel.y > 1.5) vel.y = 1.5;
      a.hotHand = 0;
      this.touch(a, "spike", vel, { special: hot ? "hot" : null });
    } else {
      this.touch(a, "over", this.arcVelocity(b.pos, best, Math.max(this.netTop + 1.8, b.pos.y + 1)));
    }
  }

  private aiServe(a: VAthlete) {
    const b = this.ball;
    const os = this.side(this.other(a.team));
    const target = new THREE.Vector3(os * rand(3, 8), BALL_R, rand(-3.8, 3.8));
    let vel: THREE.Vector3;
    if (Math.random() < this.skill.serveError) {
      // Serve error: into the net or long.
      if (Math.random() < 0.5) target.x = os * 0.2;
      else target.x = os * rand(9.6, 11);
    }
    if (Math.random() < 0.5) vel = this.arcVelocity(b.pos, target, this.netTop + rand(2.2, 3.6));
    else vel = this.driveVelocity(b.pos, target, rand(11, 14));
    if (vel.y < 2.5) vel = this.arcVelocity(b.pos, target, this.netTop + 1.6);
    this.touch(a, "serve", vel);
    this.phase = "rally";
  }

  // ---------------------------------------------------------------- spike practice
  private setupPracticeRep() {
    const setter = this.team(0).find((a) => !a.isHuman)!;
    const b = this.ball;
    b.held = setter;
    b.inPlay = false;
    b.touches = 0;
    b.touchTeam = 0;
    b.lastTeam = 0;
    b.lastHitter = setter;
    b.special = null;
    b.wobble = 0;
    this.practiceSetTimer = 1.6;
    if (this.phase !== "countdown") this.phase = "rally";
    for (const a of this.athletes) if (!a.isHuman) a.target.copy(a.home);
  }

  private practiceSetTimer = 0;

  private updatePractice(dt: number) {
    const p = this.practice;
    p.timeLeft -= dt;
    if (p.timeLeft <= 0) {
      p.timeLeft = 0;
      this.phase = "ended";
      this.phaseTimer = 1.5;
      AudioManager.whistle("long");
      return;
    }
    const b = this.ball;
    const setter = this.team(0).find((a) => !a.isHuman)!;
    if (b.held === setter) {
      this.practiceSetTimer -= dt;
      if (this.practiceSetTimer <= 0 || this.callUntil > this.time) {
        this.callUntil = 0;
        b.held = null;
        b.inPlay = true;
        b.touches = 1;
        b.touchTeam = 0;
        b.lastHitter = null;
        b.lastTeam = 0;
        const h = this.human;
        const spot = new THREE.Vector3(-clamp(Math.abs(h.pos.x) * 0.6, 0.8, 1.6), 2.7, clamp(h.pos.z, -3.6, 3.6));
        if (this.abilityActive(h, "perfectset")) h.hotHand = 6;
        this.touch(setter, "set", this.arcVelocity(b.pos, spot, 4.6), { intended: h });
      }
    } else if (b.inPlay && b.pos.y < 0.4 && b.lastTeam === 0 && b.lastHitter !== this.human && Math.abs(b.pos.x) < 9 && b.pos.x < 0) {
      // Set dropped on our side
    }
  }

  private practiceResult(kill: boolean, label: string) {
    if (this.phase !== "rally") return;
    const p = this.practice;
    const b = this.ball;
    b.inPlay = false;
    const humanSpike = b.lastHitter === this.human || label === "Dug!";
    if (kill) {
      p.streak++;
      p.kills++;
      const pts = 1 + Math.min(4, p.streak - 1) + (b.special ? 1 : 0);
      p.points += pts;
      p.best = Math.max(p.best, p.streak);
      this.human.stats.kills++;
      getMatch().toast({ kind: "goal", title: `KILL! +${pts}`, subtitle: p.streak > 1 ? `Streak ×${p.streak}` : undefined });
      AudioManager.applause(0.5);
      CameraEffects.impulse(0.15);
    } else if (humanSpike) {
      p.streak = 0;
      getMatch().toast({ kind: "warning", title: label });
    }
    this.phase = "point";
    this.phaseTimer = 1.4;
  }

  // ---------------------------------------------------------------- end / UI
  private finish() {
    const h = this.human;
    const st = h.stats;
    const practice = this.cfg.modeId === "spike-practice";
    const won = practice ? null : this.score[h.team] > this.score[this.other(h.team)];
    const rating = Math.round(Math.max(3, Math.min(10, 6 + st.kills * 0.5 + st.aces * 0.6 + st.blocks * 0.6 + st.digs * 0.25 + st.sets * 0.1 - st.errors * 0.4 + (won ? 0.6 : won === false ? -0.4 : 0))) * 10) / 10;
    const result: MatchResult = {
      modeId: this.cfg.modeId,
      score: practice ? [this.practice.points, 0] : [this.score[0], this.score[1]],
      humanTeam: 0,
      stats: getMatch().stats,
      teamShots: [0, 0],
      durationPlayed: this.time,
      rating,
      headline: practice ? `${this.practice.points} points` : won ? "Set won!" : "Set lost",
      rows: practice
        ? [
            ["Points", this.practice.points],
            ["Kills", this.practice.kills],
            ["Spikes", this.practice.attempts],
            ["Kill rate", `${this.practice.attempts ? Math.round((this.practice.kills / this.practice.attempts) * 100) : 0}%`],
            ["Best streak", this.practice.best],
          ]
        : [
            ["Kills", st.kills],
            ["Aces", st.aces],
            ["Stuff blocks", st.blocks],
            ["Digs", st.digs],
            ["Sets", st.sets],
            ["Errors", st.errors],
            ["Rally points won", st.points],
          ],
    };
    getMatch().patch({ result, phase: "ended" });
    InputManager.exitPointerLock();
    setTimeout(() => {
      // Navigate via the app store lazily to avoid a circular import at module load.
      import("@/stores/appStore").then(({ useApp }) => useApp.getState().go("results"));
    }, 400);
  }

  private publish(dt: number) {
    const m = getMatch();
    const h = this.human;
    const b = this.ball;
    const canHit = this.humanCanHit();
    const serving = this.phase === "serve" && this.server === h && b.held === h;
    const spike = canHit && this.isSpikeable();
    const nextTouch = b.touchTeam === h.team ? b.touches + 1 : 1;
    const passLabel = nextTouch >= 3 && this.cfg.modeId !== "spike-practice" ? "Free ball over" : nextTouch === 2 ? "Set" : "Bump";
    const ab = h.ability;
    m.patch({
      charge: serving && this.serveCharging ? this.serveCharge : 0,
      nearBall: canHit,
      hasBall: serving,
    });
    if (ab) {
      m.patch({
        abilityName: ab.def.name,
        abilityGlyph: ab.def.glyph,
        abilityColor: ab.def.color,
        abilityDescription: ab.def.tagline,
        abilityCharge: Math.floor(ab.charge * 50) / 50,
        abilityLeft: ab.active && ab.def.duration > 0 ? Math.ceil((ab.left / ab.def.duration) * 50) / 50 : 0,
        abilityArmed: ab.armed,
      });
    }
    this.uiTimer += dt;
    if (this.uiTimer < 0.1) return;
    this.uiTimer = 0;
    const s = getSettings().bindings;
    const k = (c: string) => c.replace(/^Key/, "").replace("ShiftLeft", "Shift");
    const hints: Array<[string, string]> = serving
      ? [[`LMB / ${k(s.shoot)} (hold)`, "Serve — aim with crosshair"]]
      : canHit
        ? [
            [`LMB / ${k(s.shoot)}`, spike ? "SPIKE!" : "Hit over"],
            [`RMB / ${k(s.pass)}`, passLabel],
          ]
        : [
            [`RMB / ${k(s.pass)}`, "Call for set"],
            [k(s.jump), "Jump / block"],
            [k(s.sprint), "Sprint"],
          ];
    const practice = this.cfg.modeId === "spike-practice";
    m.patch({
      score: practice ? (m.score[0] === this.practice.points ? m.score : [this.practice.points, 0]) : m.score[0] === this.score[0] && m.score[1] === this.score[1] ? m.score : [this.score[0], this.score[1]],
      clock: practice ? this.practice.timeLeft : 0,
      timed: practice,
      possession: this.phase === "serve" ? this.servingTeam : -1,
      stamina: playerRuntime.stamina,
      customHints: hints,
      actionLabels: { primary: serving ? "Serve" : spike ? "Spike" : "Hit", pass: canHit ? passLabel : "Set me" },
      modeInfo: practice
        ? { label: "Spike practice", value: this.practice.streak > 1 ? `Streak ×${this.practice.streak}` : "" }
        : { label: `First to ${this.cfg.pointsToWin}`, value: `${VB_TEAM_NAMES[this.servingTeam]} serving` },
      streak: practice ? this.practice.streak : 0,
    });
  }
}

function b_pos_copy(b: VBall, p: THREE.Vector3) {
  b.pos.copy(p);
  b.prev.copy(p);
}
