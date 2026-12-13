import * as THREE from "three";
import { passiveMods } from "@/game/characters/passives";
import { captainTeamNames, lineups } from "../teamNames";
import type { RapierRigidBody } from "@react-three/rapier";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { handPosition, lookDirection, playerRuntime } from "@/game/player/playerRuntime";
import { CharacterRegistry, attributeFactors, errorScale } from "@/game/characters/CharacterRegistry";
import { createPose, type AvatarPose } from "@/game/characters/CharacterAvatar";
import type { CharacterDefinition } from "@/game/characters/characterTypes";
import { getMatch, type MatchResult } from "@/stores/matchStore";
import { AbilityFx } from "@/game/effects/abilityFx";
import { getSettings } from "@/stores/settingsStore";
import { getDebug } from "@/stores/debugStore";
import { roster } from "@/data/characters/roster";
import type { Difficulty } from "../handball/handballRules";
import { AbilityState } from "../handball/handballAbilities";
import { fpHands, handsPlay } from "@/game/player/fpHands";
import { angleDiff, clamp, rand, yawTowards } from "../handball/handballMath";
import { VB_COURT } from "./index";
import { VOLLEYBALL_ABILITIES, volleyballAbilityFor, type VolleyballAbilityDef, type VolleyballAbilityId } from "./volleyballAbilities";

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

/** Jump-timing quality at or above which a spike counts as perfect. */
const PERFECT_TIMING = 0.78;

function specialColor(s: string | null) {
  if (s === "thunder") return VOLLEYBALL_ABILITIES.thunder.color;
  if (s === "float") return VOLLEYBALL_ABILITIES.float.color;
  if (s === "sky") return VOLLEYBALL_ABILITIES.skyspike.color;
  if (s === "quick") return VOLLEYBALL_ABILITIES.turbo.color;
  return "#ffd23f";
}
/** The player's jump in volleyball (matches VolleyballGame's PlayerController: jumpScale 1.2, gravity 19). */
const JUMP_V0 = 5.6 * 1.2;
const PLAYER_G = 19;
/** Horizontal speed at take-off that counts as a full approach run. */
const FULL_APPROACH = 5.5;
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
  /** Rally seconds left "On Fire" (arcade streak: every attack is a hot attack). */
  onFire: number;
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
  special: "thunder" | "float" | "hot" | "sky" | "quick" | null;
  /** Attack aimed off the blocker's hands so it flies out ("tooling" the block). */
  tool: boolean;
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

interface HitPlan {
  kind: NonNullable<VBall["lastKind"]>;
  vel: THREE.Vector3;
  special: VBall["special"];
  wobble: number;
  /** Armed ability this contact consumes. */
  ability: VolleyballAbilityId | null;
  intended: VAthlete | null;
  label: string;
  target?: THREE.Vector3;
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
  /** Chance an attacker answers a raised block (tip, roll shot or tooling it). */
  beatBlock: number;
}

/** Opponents. Tuned so a match is winnable and fun, harder levels just ask more of you. */
const SKILL: Record<Difficulty, VSkill> = {
  easy: { move: 3.9, reaction: 0.5, passError: 1.5, serveError: 0.16, spikeSpeed: [10, 12.5], spikeError: 0.26, shank: 0.22, block: 0.1, beatBlock: 0.2 },
  normal: { move: 4.5, reaction: 0.38, passError: 1.1, serveError: 0.1, spikeSpeed: [11.5, 14.5], spikeError: 0.18, shank: 0.14, block: 0.2, beatBlock: 0.35 },
  hard: { move: 5.2, reaction: 0.26, passError: 0.7, serveError: 0.06, spikeSpeed: [13.5, 17.5], spikeError: 0.11, shank: 0.08, block: 0.35, beatBlock: 0.55 },
};

/** Your AI teammates: always reliable, so rallies are won or lost by you. */
const MATE_SKILL: VSkill = { move: 5.6, reaction: 0.22, passError: 0.45, serveError: 0.04, spikeSpeed: [13, 17], spikeError: 0.1, shank: 0.05, block: 0.35, beatBlock: 0.5 };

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
const _tp = new THREE.Vector3();
const _tv = new THREE.Vector3();

export class VolleyballSim {
  readonly cfg: VSimConfig;
  /** Opponent skill. */
  readonly skill: VSkill;
  readonly mateSkill: VSkill;
  /** Skill of an AI athlete: teammates of the human use MATE_SKILL. */
  private sk(a: VAthlete) {
    return a.team === this.human.team ? this.mateSkill : this.skill;
  }
  readonly athletes: VAthlete[] = [];
  teamNames: [string, string] = VB_TEAM_NAMES;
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
  /** Sim time the cached path was computed at (pathTimes are relative to it). */
  pathT0 = 0;
  landing: THREE.Vector3 | null = null;
  private pathTimer = 0;
  private pathHit = -1;
  /** Player responsible for the next touch per team. */
  receiver: [VAthlete | null, VAthlete | null] = [null, null];
  private uiTimer = 0;
  private lastCountdown = -1;
  private rallyLength = 0;
  /** Spike practice */
  practice = { points: 0, streak: 0, best: 0, timeLeft: 60, kills: 0, attempts: 0, bullseyes: 0 };
  /** Spike practice: glowing target on the far court (x, z, radius). Hitting it pays a bonus and moves it. */
  practiceTarget = { x: 5.5, z: 2, r: 1.1, pulse: 0 };
  private lastPointReason = "";

  constructor(cfg: VSimConfig) {
    this.cfg = cfg;
    this.skill = SKILL[cfg.difficulty];
    this.mateSkill = MATE_SKILL;
    this.netTop = cfg.netHeight;
    getMatch().reset();
    const humanChar = CharacterRegistry.get(cfg.humanCharacterId);
    this.human = this.createAthlete("human", humanChar, 0, true);
    this.athletes.push(this.human);
    const others = roster.filter((c) => c.id !== humanChar.id);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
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
      tool: false,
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
    this.teamNames = captainTeamNames(this.athletes, VB_TEAM_NAMES);
    const m = getMatch();
    m.patch({
      teamNames: this.teamNames,
      lineups: cfg.modeId === "spike-practice" ? null : lineups(this.athletes),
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
      factors: attributeFactors(character.attributes, passiveMods(character)),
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
      ability:
        isHuman || getSettings().botAbilities
          ? new AbilityState(volleyballAbilityFor(character.abilities, Math.max(0, idx)), isHuman ? 0.6 : rand(0.15, 0.55))
          : null,
      abilityFlash: 0,
      hotHand: 0,
      onFire: 0,
      highlight: false,
      stats: emptyVStats(),
    };
  }

  side(team: VTeam) {
    return team === 0 ? -1 : 1;
  }

  /** 1v1: a lone player may play all three touches. */
  solo(t: VTeam) {
    return this.cfg.modeId === "match" && this.team(t).length === 1;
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
    } else if (n === 1) {
      spots.push([4.6, 0, "hitter", true]);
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

  private fireRun: { a: VAthlete | null; n: number } = { a: null, n: 0 };

  /**
   * Arcade streak: the same player winning two points in a row with a kill,
   * ace or block catches fire; losing a point puts that team's fire out.
   */
  private fireStreak(team: VTeam, a: VAthlete | null, stat: keyof VStats | undefined) {
    for (const x of this.athletes) if (x.team !== team) x.onFire = 0;
    const scored = !!a && a.team === team && (stat === "kills" || stat === "aces" || stat === "blocks");
    if (!scored) {
      this.fireRun = { a: null, n: 0 };
      return;
    }
    if (this.fireRun.a === a) this.fireRun.n++;
    else this.fireRun = { a, n: 1 };
    if (this.fireRun.n === 2 && getSettings().arcadeTwists) {
      a.onFire = 30;
      const ours = a.team === this.human.team;
      getMatch().toast({
        kind: ours ? "streak" : "warning",
        title: a.isHuman ? "YOU'RE ON FIRE!" : `${a.name} is on fire!`,
        subtitle: a.isHuman ? "Every attack is a hot attack" : ours ? "Set the hot hitter" : "Block them!",
      });
      AbilityFx.burst(a.pos, "#ff8a1f", 1.4, true);
    }
  }

  private pointTo(team: VTeam, reason: string, credit?: { a: VAthlete | null; stat: keyof VStats } | null) {
    if (this.phase !== "rally" && this.phase !== "serve") return;
    const b = this.ball;
    if (b.special && b.lastTeam === team) AbilityFx.burst({ x: b.pos.x, y: 0, z: b.pos.z }, specialColor(b.special), 1.5, true);
    b.inPlay = false;
    {
      const ours = team === this.human.team;
      const tc = VB_TEAM_COLORS[team];
      AbilityFx.confetti({ x: b.pos.x, y: Math.max(0.3, b.pos.y), z: b.pos.z }, [tc, "#ffffff", "#ffd23f"], ours ? 140 : 40);
    }
    this.phase = "point";
    this.phaseTimer = 2.2;
    this.lastPointReason = reason;
    if (credit?.a) credit.a.stats[credit.stat]++;
    // Good plays charge your ability faster.
    if (credit?.a?.ability && credit.a.team === team) {
      const bonus = credit.stat === "blocks" ? 0.2 : credit.stat === "aces" ? 0.15 : credit.stat === "kills" ? 0.12 : 0;
      credit.a.ability.charge = Math.min(1, credit.a.ability.charge + bonus);
    }
    for (const a of this.team(team)) a.stats.points++;
    const forHuman = team === this.human.team;
    AudioManager.whistle("short");
    if (this.cfg.modeId === "spike-practice") return;
    this.score[team]++;
    getMatch().toast({ kind: forHuman ? "goal" : "warning", title: `Point ${this.teamNames[team]}`, subtitle: reason });
    this.fireStreak(team, credit?.a ?? null, credit?.stat);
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

    this.trackTakeoff();
    if (this.phase !== "countdown") this.humanInput(dt);
    this.updateAimPreview(realDt);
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
    playerRuntime.speedMultiplier = this.abilityActive(h, "turbo") ? 1.6 : 1;
    playerRuntime.staminaFree = this.abilityActive(h, "turbo");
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
      if (b.held.isHuman) {
        // Serve toss: ball in the left hand, rising as the serve winds up.
        const c = this.serveCharging ? this.serveCharge : 0;
        const yaw = playerRuntime.yaw;
        this.eye(b.pos)
          .addScaledVector(_w.set(-Math.sin(yaw), 0, -Math.cos(yaw)), 0.6)
          .addScaledVector(_w.set(Math.cos(yaw), 0, -Math.sin(yaw)), -0.14 + c * 0.08);
        b.pos.y += -0.3 + c * 0.42;
      }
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
      const t = this.practiceTarget;
      const bull = Math.hypot(b.pos.x - t.x, b.pos.z - t.z) <= t.r + BALL_R;
      this.practiceResult(inCourt && sideTeam === 1 && b.lastTeam === 0, inCourt ? (sideTeam === 1 ? "Kill!" : "Dropped") : "Out", bull);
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
      this.pointTo(winner, b.lastKind === "block" ? "Off the block" : "Out", { a: b.lastHitter, stat: "errors" });
    }
  }

  // ---------------------------------------------------------------- hits
  /**
   * Applies a contact. Handles the touch count, double touches and stats.
   * Returns false if the touch was a fault (point already awarded).
   */
  private touch(a: VAthlete, kind: NonNullable<VBall["lastKind"]>, vel: THREE.Vector3, opts: { intended?: VAthlete | null; special?: VBall["special"]; wobble?: number; tool?: boolean } = {}) {
    const b = this.ball;
    if (b.held && b.held !== a) return false;
    const block = kind === "block";
    if (!block && b.inPlay) {
      if (b.touchTeam !== a.team) {
        b.touchTeam = a.team;
        b.touches = 1;
      } else {
        b.touches++;
        if (b.lastHitter === a && !b.lastWasBlock && !this.solo(a.team)) {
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
    if (kind === "pass" && b.lastTeam !== null && b.lastTeam !== a.team && (b.lastKind === "spike" || b.lastKind === "attack" || b.lastKind === "serve")) {
      a.stats.digs++;
      if (a.ability && !a.ability.active && !a.ability.armed) a.ability.charge = Math.min(1, a.ability.charge + 0.06);
    }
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
    if (b.special) AbilityFx.burst(a.pos, specialColor(b.special), b.special === "float" ? 0.6 : 0.9, b.special !== "float");
    b.tool = opts.tool ?? false;
    b.wobble = opts.wobble ?? 0;
    b.wobblePhase = rand(0, 6);
    b.hitId++;
    this.pathTimer = 0;
    this.rallyLength++;
    a.hitCooldown = 0.35;
    if (a.isHuman) {
      const overhead = b.pos.y > a.pos.y + playerRuntime.eyeHeight - 0.2;
      const pose = kind === "block" ? "block" : kind === "spike" || kind === "serve" ? "spike" : overhead ? (kind === "attack" ? "spike" : "set") : "bump";
      handsPlay(pose, pose === "bump" ? 0.3 : 0.34);
    }
    const overheadBody = b.pos.y > a.pos.y + a.airY + 1.55;
    a.pose.action =
      kind === "spike" || kind === "serve" || kind === "attack" ? "spike" : kind === "block" ? "block" : kind === "set" || overheadBody ? "set" : "bump";
    a.pose.actionTime = 0;
    const power = vel.length();
    AudioManager.play(kind === "spike" ? "impact" : "catch", clamp(power / 18, 0.3, 1), b.pos);
    if (kind === "spike" && a.isHuman) {
      CameraEffects.impulse(0.18 + (b.special === "thunder" ? 0.25 : 0));
      CameraEffects.kickFov(b.special === "thunder" ? 6 : 3);
      CameraEffects.punch(b.special ? 1 : clamp((power - 12) / 10, 0.25, 0.8));
    }
    return true;
  }

  /** Horizontal distance flown (with drag) until the ball descends through `y`. */
  private travel(from: THREE.Vector3, vel: THREE.Vector3, y: number) {
    const p = _tp.copy(from);
    const v = _tv.copy(vel);
    for (let i = 0; i < 500; i++) {
      this.integrate(p, v, 1 / 100, 0, 0);
      if (v.y < 0 && p.y <= y) return Math.hypot(p.x - from.x, p.z - from.z);
    }
    return null;
  }

  /** Corrects the horizontal speed so the ball really reaches `to` despite drag. */
  private refine(from: THREE.Vector3, to: THREE.Vector3, vel: THREE.Vector3) {
    const want = Math.hypot(to.x - from.x, to.z - from.z);
    if (want < 0.2) return vel;
    for (let i = 0; i < 4; i++) {
      const got = this.travel(from, vel, to.y);
      if (!got) break;
      const k = want / got;
      if (Math.abs(k - 1) < 0.01) break;
      vel.x *= k;
      vel.z *= k;
    }
    return vel;
  }

  /** Velocity that goes from `from` to `to` peaking at height `apex`. */
  arcVelocity(from: THREE.Vector3, to: THREE.Vector3, apex: number, out = new THREE.Vector3()) {
    const top = Math.max(apex, from.y + 0.2, to.y + 0.2);
    const vy = Math.sqrt(2 * G * (top - from.y));
    const tUp = vy / G;
    const tDown = Math.sqrt((2 * (top - to.y)) / G);
    const T = tUp + tDown;
    out.set((to.x - from.x) / T, vy * 1.01, (to.z - from.z) / T);
    return this.refine(from, to, out);
  }

  /** Straight-ish attack: reach `to` with horizontal speed `speed`. */
  driveVelocity(from: THREE.Vector3, to: THREE.Vector3, speed: number, out = new THREE.Vector3()) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.max(0.01, Math.hypot(dx, dz));
    // Drag slows the ball: aim with the average speed, then correct the range.
    const t = dist / (speed * Math.max(0.6, 1 - DRAG * speed * (dist / speed) * 0.5));
    const vy = (to.y - from.y + 0.5 * G * t * t) / t;
    out.set((dx / dist) * speed, vy, (dz / dist) * speed);
    return this.refine(from, to, out);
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
      // Check with the real flight (gravity + drag), with room for the ball's radius.
      const y = this.netCrossY(from, vel) ?? -1;
      if (y > this.netTop + BALL_R + 0.1) break;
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
    let r = 1.35 * passiveMods(this.human.character).reach;
    if (this.abilityActive(this.human, "magnet")) r = 2.0;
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
    const hi = h.pos.y + playerRuntime.eyeHeight + 0.75;
    const cy = clamp(b.pos.y, lo, hi);
    return Math.hypot(b.pos.x - cx, b.pos.y - cy, b.pos.z - cz);
  }

  private humanCanHit() {
    const b = this.ball;
    if (!b.inPlay || b.held || this.humanCooldown > 0 || this.phase !== "rally") return false;
    if (b.lastHitter === this.human && b.lastKind !== "block" && b.touchTeam === this.human.team && !this.solo(this.human.team)) return false;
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

  /** Floor point the crosshair points at on our own side (for aimed passes / sets). */
  private ownAimPoint(out: THREE.Vector3, eye: THREE.Vector3) {
    lookDirection(_look);
    const s = this.side(this.human.team);
    const t = _look.y < -0.05 ? -(eye.y - BALL_R) / _look.y : 6;
    out.copy(eye).addScaledVector(_look, Math.min(t, 12));
    out.x = s * clamp(out.x * s, 0.9, VB_COURT.halfLength - 0.5);
    out.z = clamp(out.z, -VB_COURT.halfWidth + 0.4, VB_COURT.halfWidth - 0.4);
    out.y = 0;
    return out;
  }

  private eye(out = new THREE.Vector3()) {
    const h = this.human;
    return out.set(h.pos.x, h.pos.y + playerRuntime.eyeHeight, h.pos.z);
  }

  /** Teammate inside a narrow cone around the crosshair, if any. */
  private lookedAtTeammate(h: VAthlete) {
    lookDirection(_look);
    const fl = Math.hypot(_look.x, _look.z) || 1;
    let best: VAthlete | null = null;
    let bestDot = 0.93;
    for (const m of this.team(h.team)) {
      if (m === h) continue;
      const to = _v.copy(m.pos).sub(h.pos).setY(0);
      const d = to.length();
      if (d < 0.5) continue;
      const dot = (to.x * _look.x + to.z * _look.z) / (d * fl);
      if (dot > bestDot) {
        bestDot = dot;
        best = m;
      }
    }
    return best;
  }

  /** The teammate best placed to attack a set from the player (front row, nearest the net). */
  private autoHitter(h: VAthlete): VAthlete | null {
    let best: VAthlete | null = null;
    let bestScore = -Infinity;
    for (const m of this.team(h.team)) {
      if (m === h) continue;
      const score = (m.front ? 3 : 0) + (m.role === "hitter" ? 1 : 0) - Math.abs(m.pos.x) * 0.4 - Math.abs(m.pos.z - h.pos.z) * 0.15;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  /** Raises an arc's apex until it clears the tape. */
  private clearingArc(from: THREE.Vector3, to: THREE.Vector3, apex: number) {
    let vel = this.arcVelocity(from, to, apex);
    if (Math.sign(from.x) === Math.sign(to.x) || Math.abs(vel.x) < 0.3) return vel;
    for (let i = 0; i < 24; i++) {
      const y = this.netCrossY(from, vel) ?? -1;
      if (y > this.netTop + BALL_R + 0.15) break;
      apex += 0.35;
      vel = this.arcVelocity(from, to, apex);
    }
    return vel;
  }

  /**
   * What the player's contact would do right now. Shared by the real hit and
   * the aim preview (`dry` = no randomness, no side effects).
   */
  planHit(button: "hit" | "pass", charge: number, from: THREE.Vector3, dry: boolean): HitPlan {
    const h = this.human;
    const b = this.ball;
    const ab = h.ability;
    const eye = this.eye();
    const os = this.side(this.other(h.team));
    const s = this.side(h.team);
    const nextTouch = b.touchTeam === h.team && b.inPlay ? b.touches + 1 : 1;
    const plan: HitPlan = { kind: "attack", vel: new THREE.Vector3(), special: null, wobble: 0, ability: null, intended: null, label: "" };
    const float = ab?.armed && ab.def.id === "float";
    const thunder = ab?.armed && ab.def.id === "thunder";

    const airborne = !playerRuntime.grounded;
    const atNet = airborne && from.y > this.netTop + 0.05 && Math.abs(from.x) < 4.5;
    const tip = button === "pass" && atNet && (nextTouch >= 2 || this.cfg.modeId === "spike-practice");
    if (button === "hit" || tip || (nextTouch >= 3 && this.cfg.modeId !== "spike-practice")) {
      const target = this.aimPoint(new THREE.Vector3(), eye);
      // For spikes `charge` is the jump-timing quality (1 = contact right at the top).
      const spike = button === "hit" && atNet;
      if (tip) {
        // Tip: soft, just over the block into the short zone.
        target.x = os * clamp(Math.abs(target.x), 1.2, 3.4);
        plan.vel = this.clearingArc(from, target, Math.max(this.netTop + 0.55, from.y + 0.15));
        plan.kind = "attack";
        plan.label = "Tip";
      } else if (spike) {
        // Sky Spike: hanging in the air makes the timing forgiving.
        if (this.skyJump) charge = Math.max(charge, 0.85);
        // Lightning: the quick attack is always on time.
        const quick = this.abilityActive(h, "turbo");
        if (quick) charge = Math.max(charge, 0.9);
        let sp = THREE.MathUtils.lerp(11, 21.5, Math.pow(charge, 1.3)) * h.factors.shooting * passiveMods(h.character).power;
        // A full approach run adds up to 12% power (a standing jump spike is weaker).
        sp *= 1 + 0.12 * this.approach();
        if (!dry && charge < 0.8) {
          // Mistimed: the contact is off-centre and the ball sprays.
          const err = (0.8 - charge) * 2.2 * errorScale(h.factors.shooting) * passiveMods(h.character).aimError;
          target.x += rand(-err, err) * 0.6;
          target.z += rand(-err, err);
        }
        if (h.hotHand > 0) {
          sp *= 1.2;
          plan.special = "hot";
        }
        if (thunder) {
          sp *= 1.35;
          plan.special = "thunder";
          plan.ability = "thunder";
        }
        if (!plan.special && this.skyJump) {
          sp *= 1.25;
          plan.special = "sky";
        }
        if (!plan.special && quick) {
          sp *= 1.15;
          plan.special = "quick";
        }
        plan.vel = this.spikeVelocity(from, target, sp);
        plan.kind = "spike";
        plan.label = charge >= PERFECT_TIMING ? "Perfect spike" : charge >= 0.45 ? "Spike" : "Mistimed spike";
      } else {
        // Standing hit / free ball: charge flattens the arc.
        const apex = Math.max(from.y + 0.2, THREE.MathUtils.lerp(this.netTop + 2.4, this.netTop + 0.7, charge));
        plan.vel = this.clearingArc(from, target, apex);
        plan.kind = button === "pass" ? "over" : "attack";
        plan.label = button === "pass" ? "Free ball" : charge > 0.6 ? "Drive" : "Lob";
      }
      if (float && !plan.ability) {
        plan.special = "float";
        plan.wobble = plan.kind === "spike" ? 3.4 : 3;
        plan.ability = "float";
      }
      return plan;
    }

    // Pass / set: to the teammate in the crosshair, otherwise to the floor spot aimed at.
    const perfect = this.abilityActive(h, "magnet") || this.abilityActive(h, "perfectset");
    const set = nextTouch === 2;
    // Setting: if you aren't looking at anyone, the set goes to your best-placed hitter.
    const mate = this.lookedAtTeammate(h) ?? (set && !this.solo(h.team) && this.cfg.modeId !== "spike-practice" ? this.autoHitter(h) : null);
    const to = new THREE.Vector3();
    if (this.solo(h.team)) {
      // 1v1: play it to yourself, a step closer to the net.
      to.set(s * clamp(Math.abs(h.pos.x) - 1.0, 0.9, VB_COURT.halfLength - 1), 2.4, clamp(h.pos.z, -4, 4));
    } else if (mate) {
      if (set) to.set(s * 1.1, 2.6, clamp(mate.pos.z, -3.8, 3.8));
      else to.set(s * clamp(Math.abs(mate.pos.x), 1.2, 3.5), 2.4, clamp(mate.pos.z, -4, 4));
    } else {
      this.ownAimPoint(to, eye);
      to.y = set ? 2.6 : 2.4;
    }
    if (!dry && !perfect) {
      // Clean contact (ball right on the platform / hands) = accurate; edge of reach = wild.
      const err = 0.21 * errorScale(h.factors.passing) * THREE.MathUtils.lerp(2.2, 0.5, charge) * passiveMods(h.character).passError;
      to.x += rand(-err, err);
      to.z += rand(-err, err);
    }
    const apex = Math.max(set ? 4.4 : 4.6, from.y + 0.9);
    plan.vel = this.arcVelocity(from, to, apex);
    plan.kind = set ? "set" : "pass";
    plan.intended = mate;
    plan.label = this.solo(h.team) ? "Self-set" : `${set ? "Set" : "Bump"}${mate ? ` → ${mate.name}` : ""}`;
    if (this.solo(h.team)) plan.intended = h;
    plan.target = to;
    return plan;
  }

  private executeHit(button: "hit" | "pass", charge: number) {
    const h = this.human;
    const b = this.ball;
    const plan = this.planHit(button, charge, b.pos.clone(), false);
    if (plan.ability) this.consumeArmed(h);
    if (plan.special === "sky") this.consumeArmed(h);
    if (plan.special === "quick" && h.ability) {
      h.ability.left = 0; // the quick is the payoff: Lightning ends with it
      getMatch().toast({ kind: "streak", title: "Lightning quick!" });
    }
    if (plan.special === "hot") h.hotHand = 0;
    const ok = this.touch(h, plan.kind, plan.vel, { special: plan.special, wobble: plan.wobble, intended: plan.intended });
    if (ok && plan.kind === "spike" && this.cfg.modeId === "spike-practice") this.practice.attempts++;
    if (ok && plan.kind === "spike") {
      const run = this.approach();
      if (charge >= PERFECT_TIMING) {
        CameraEffects.impulse(0.14 + run * 0.1);
        CameraEffects.forceSlow(0.2, 0.09); // hit-stop: feel the contact
        AudioManager.play("impact", 1, b.pos);
        getMatch().toast({ kind: "streak", title: "Perfect timing!", subtitle: run > 0.7 ? "Full approach: maximum power" : run < 0.3 ? "Run into your jump for even more power" : undefined });
      } else if (charge < 0.45) {
        const jumpOff = this.jumpTiming() < this.contactQuality();
        getMatch().toast({
          kind: "info",
          title: charge < 0.2 ? "Mistimed!" : "A bit off",
          subtitle: jumpOff
            ? playerRuntime.velocity.y > 0
              ? "Still rising: hit at the top of your jump"
              : "Already falling: jump a moment later"
            : "Ball too far away: get under it, right above your hitting hand",
        });
      }
    }
    if (ok && (plan.kind === "set" || plan.kind === "pass") && plan.intended) {
      const mate = plan.intended;
      if (plan.target) mate.target.set(plan.target.x, 0, plan.target.z);
      this.receiver[h.team] = mate;
      if (plan.kind === "set" && this.abilityActive(h, "perfectset")) mate.hotHand = 6;
    }
    this.humanCooldown = 0.3;
  }

  /** Per-button hold state for the charge-and-release controls. */
  private buttons: Record<"hit" | "pass", { held: boolean; charge: number; prevD: number; buffer: number; bufCharge: number; heldTime: number }> = {
    hit: { held: false, charge: 0, prevD: Infinity, buffer: 0, bufCharge: 0, heldTime: 0 },
    pass: { held: false, charge: 0, prevD: Infinity, buffer: 0, bufCharge: 0, heldTime: 0 },
  };
  /** Where the current charge would send the ball (aim preview). */
  aimPreview: { pos: THREE.Vector3; net: boolean; kind: "hit" | "pass" | "serve"; label: string } | null = null;
  private previewTimer = 0;

  /** 0–1 charge of whatever the player is winding up (for HUD + hands). */
  get humanCharge() {
    if (this.serveCharging) return this.serveCharge;
    const hit = this.buttons.hit;
    return Math.max(hit.held && !playerRuntime.grounded ? hit.charge : 0, this.buttons.pass.held ? this.buttons.pass.charge : 0);
  }

  private humanInput(dt: number) {
    const h = this.human;
    const b = this.ball;
    const live = this.phase === "rally" || this.phase === "serve";
    if (!live) {
      this.buttons.hit.held = this.buttons.pass.held = false;
      return;
    }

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
    if (b.inPlay && (!playerRuntime.grounded || this.abilityActive(h, "wall"))) this.tryBlock(h);

    // ---- Hit / pass: hold while the ball comes, release to play it.
    // Holding through: contact happens automatically at the closest point.
    for (const btn of ["hit", "pass"] as const) {
      const action = btn === "hit" ? "primary" : "pass";
      const st = this.buttons[btn];
      if (InputManager.wasPressed(action)) {
        st.held = true;
        st.charge = 0;
        st.heldTime = 0;
        st.prevD = Infinity;
      }
      if (st.held) {
        st.charge = btn === "hit" ? this.hitTiming() : this.passQuality();
        st.heldTime += dt;
        const canHit = this.humanCanHit();
        const d = canHit ? this.humanContactDistance() : Infinity;
        if (!InputManager.isDown(action)) {
          st.held = false;
          if (canHit) this.executeHit(btn, st.charge);
          else {
            st.buffer = this.time + 0.22;
            st.bufCharge = st.charge;
            // Quick tap with no ball nearby: call for a set.
            const near = b.inPlay && b.pos.distanceTo(h.pos) < 3.5;
            if (btn === "pass" && st.heldTime < 0.3 && !near && (b.touchTeam === h.team || b.lastTeam === h.team || this.cfg.modeId === "spike-practice")) {
              st.buffer = 0;
              this.callUntil = this.time + 2.5;
              AudioManager.ui_("select");
              getMatch().toast({ kind: "info", title: "Set me!" });
            }
          }
        } else if (canHit && (d > st.prevD + 0.02 || b.pos.y <= this.idealContactY(btn))) {
          st.held = false;
          this.executeHit(btn, st.charge);
        }
        st.prevD = d;
      }
      if (st.buffer > this.time && this.humanCanHit()) {
        st.buffer = 0;
        this.executeHit(btn, btn === "hit" ? this.hitTiming() : this.passQuality());
      }
    }
  }

  /**
   * Hit quality right now (0–1). In the air: jump timing (1 at the top) blended
   * with how close the ball is to the hitting hand. Standing: contact only.
   */
  hitTiming(): number {
    // Standing hits: only how cleanly you meet the ball counts.
    const bonus = passiveMods(this.human.character).timing;
    if (playerRuntime.grounded) return Math.min(1, this.contactQuality() + bonus);
    const jump = this.jumpTiming();
    const contact = this.contactQuality();
    // Both matter: a blend, but neither may be badly off.
    return Math.min(1, Math.min(jump * 0.6 + contact * 0.4, jump + 0.25, contact + 0.25) + bonus);
  }

  /** Pass quality: how close the ball is to where a bump / set is played. */
  private passQuality() {
    const h = this.human;
    const b = this.ball;
    const d = Math.abs(b.pos.y - this.idealContactY("pass"));
    const flat = Math.hypot(b.pos.x - h.pos.x, b.pos.z - h.pos.z);
    return clamp(1 - Math.max(0, d - 0.25) / 1.2 - Math.max(0, flat - 0.5) / 1.4, 0, 1);
  }

  /** 1 at the top of the jump, less while still rising or already falling. */
  private jumpTiming() {
    const v0 = JUMP_V0 * Math.sqrt(this.human.factors.jumping);
    return clamp(1 - Math.pow(Math.abs(playerRuntime.velocity.y) / v0, 1.5), 0, 1);
  }

  /** Take-off: remember how fast the player was running into the jump. */
  private wasGrounded = true;
  private takeoffSpeed = 0;
  private trackTakeoff() {
    const g = playerRuntime.grounded;
    if (this.wasGrounded && !g) this.takeoffSpeed = Math.hypot(playerRuntime.velocity.x, playerRuntime.velocity.z);
    if (g) this.takeoffSpeed = 0;
    this.wasGrounded = g;
  }

  /** 0–1: how much of a run-up the current jump had. */
  private approach() {
    return clamp(this.takeoffSpeed / FULL_APPROACH, 0, 1);
  }

  /**
   * Seconds until the player should jump to meet the ball at the top of the
   * jump, or null when there's no attack coming to them.
   */
  jumpCue(): number | null {
    const h = this.human;
    const b = this.ball;
    if (this.phase !== "rally" || !b.inPlay || b.held || !playerRuntime.grounded) return null;
    const practice = this.cfg.modeId === "spike-practice";
    const ours = b.touchTeam === h.team && (b.lastKind === "set" || b.touches >= 2 || this.solo(h.team) || practice);
    if (!ours || b.lastHitter === h) return null;
    const v0 = JUMP_V0 * Math.sqrt(h.factors.jumping);
    const tApex = v0 / PLAYER_G;
    const apexH = (v0 * v0) / (2 * PLAYER_G);
    const handY = h.pos.y + playerRuntime.eyeHeight + 0.5 + apexH;
    if (handY < this.netTop + 0.05) return null;
    const cp = this.contactPoint(h.team, handY);
    if (!cp || cp.p.y < handY - 0.3) return null;
    if (Math.abs(cp.p.x) > 4.5 || Math.hypot(cp.p.x - h.pos.x, cp.p.z - h.pos.z) > 2.2) return null;
    return cp.t + this.pathT0 - this.time - tApex;
  }

  /** 1 when the ball is right at the hitting hand (above the head, slightly in front), 0 at the edge of reach. */
  private contactQuality() {
    const h = this.human;
    const b = this.ball;
    lookDirection(_look);
    const fl = Math.hypot(_look.x, _look.z) || 1;
    const hx = h.pos.x + (_look.x / fl) * 0.4;
    const hz = h.pos.z + (_look.z / fl) * 0.4;
    const hy = h.pos.y + playerRuntime.eyeHeight + 0.5;
    const d = Math.hypot(b.pos.x - hx, b.pos.y - hy, b.pos.z - hz);
    return clamp(1 - (d - 0.2) / Math.max(0.3, this.humanReach() - 0.2), 0, 1);
  }

  /** Height where a held button makes contact automatically: high for hits, waist / forehead for passes. */
  private idealContactY(btn: "hit" | "pass") {
    const h = this.human;
    const top = h.pos.y + playerRuntime.eyeHeight;
    if (btn === "hit") return top + 0.3;
    const b = this.ball;
    // A ball coming in high gets set overhead, otherwise bumped low.
    return b.pos.y > top + 0.4 && b.vel.y > -6 ? top + 0.15 : h.pos.y + 1.0;
  }

  /** Recomputes the aim preview marker a few times per second. */
  private updateAimPreview(dt: number) {
    this.previewTimer -= dt;
    if (this.previewTimer > 0) return;
    this.previewTimer = 0.05;
    const h = this.human;
    const b = this.ball;
    let plan: { vel: THREE.Vector3; from: THREE.Vector3; kind: "hit" | "pass" | "serve"; label: string } | null = null;
    if (this.serveCharging && b.held === h) {
      const sp = this.planServe(this.serveCharge, true);
      plan = { vel: sp.vel, from: sp.from, kind: "serve", label: "Serve" };
    } else {
      for (const btn of ["hit", "pass"] as const) {
        const st = this.buttons[btn];
        if (!st.held) continue;
        // Contact point: the ball if it's close, otherwise in front of the player.
        const from = b.inPlay && !b.held && this.humanContactDistance() < 2.2
          ? b.pos.clone()
          : this.eye().addScaledVector(_v.set(-Math.sin(playerRuntime.yaw), 0, -Math.cos(playerRuntime.yaw)), 0.4).add(_w.set(0, playerRuntime.grounded ? -0.35 : 0.45, 0));
        const p = this.planHit(btn, st.charge, from, true);
        plan = { vel: p.vel, from, kind: btn, label: p.label };
      }
    }
    if (!plan) {
      this.aimPreview = null;
      return;
    }
    const p = plan.from.clone();
    const v = plan.vel.clone();
    let net = false;
    for (let i = 0; i < 240; i++) {
      const px = p.x;
      this.integrate(p, v, 1 / 60, 0, 0);
      if (Math.sign(px) !== Math.sign(p.x) && p.y < this.netTop + BALL_R && Math.abs(p.z) < NET_HALF + 0.3) {
        net = true;
        p.x = 0;
        break;
      }
      if (p.y <= BALL_R) break;
    }
    this.aimPreview = { pos: p.setY(0), net, kind: plan.kind, label: plan.label };
  }

  private planServe(charge: number, dry: boolean) {
    const h = this.human;
    const eye = this.eye();
    const from = eye.clone().addScaledVector(_v.set(-Math.sin(playerRuntime.yaw), 0, -Math.cos(playerRuntime.yaw)), 0.4);
    from.y += 0.35;
    const target = this.aimPoint(new THREE.Vector3(), eye);
    const os = this.side(this.other(h.team));
    target.x = os * clamp(target.x * os, 0.5, VB_COURT.halfLength + 2.5);
    const ab = h.ability;
    let special: VBall["special"] = null;
    let wobble = 0;
    // Power → flatter, faster serve (riskier at the net).
    let hs = THREE.MathUtils.lerp(10.5, 17.5, Math.pow(charge, 1.2)) * h.factors.shooting;
    if (ab?.armed && ab.def.id === "thunder") {
      hs *= 1.3;
      special = "thunder";
    } else if (ab?.armed && ab.def.id === "float") {
      special = "float";
      wobble = 4;
    }
    // Gentle serves float high and safe; full power is flat and fast — both clear the tape.
    const vel = charge < 0.35 ? this.arcVelocity(from, target, this.netTop + THREE.MathUtils.lerp(3.2, 2.0, charge / 0.35)) : this.serveDrive(from, target, hs);
    void dry;
    return { from, vel, special, wobble };
  }

  private humanServe() {
    const h = this.human;
    const charge = this.serveCharge;
    this.serveCharging = false;
    this.serveCharge = 0;
    const sp = this.planServe(charge, false);
    if (sp.special) this.consumeArmed(h);
    b_pos_copy(this.ball, sp.from);
    this.touch(h, "serve", sp.vel, { special: sp.special, wobble: sp.wobble });
    this.phase = "rally";
    this.humanCooldown = 0.3;
    this.aimPreview = null;
    CameraEffects.impulse(0.06 + charge * 0.1);
  }

  /** Debug / tests: perform a contact right now. */
  debugHumanHit(button: "hit" | "pass", charge: number) {
    if (this.humanCanHit()) this.executeHit(button, charge);
  }

  private tryBlock(a: VAthlete) {
    const b = this.ball;
    if (!b.inPlay || b.lastTeam === a.team || b.lastTeam === null) return;
    if (b.lastKind !== "spike" && b.lastKind !== "attack") return;
    if (b.special === "thunder" || b.special === "hot" || b.special === "sky" || b.special === "quick") return; // unblockable
    const s = this.side(a.team);
    if (Math.abs(a.pos.x) > 1.3 || b.pos.x * s < -0.6 || b.pos.x * s > 0.6) return;
    const wall = this.abilityActive(a, "wall");
    let handsY = a.isHuman ? a.pos.y + playerRuntime.eyeHeight + 0.45 : a.pos.y + 2.25 * (a.character.appearance.height / 1.75) + a.airY;
    // The Wall: a huge block even from a standing jump-less position.
    if (wall) handsY = Math.max(handsY, this.netTop + 0.75);
    if (b.pos.y < this.netTop - 0.1) return;
    const reach = wall ? 1.9 : a.isHuman ? 0.9 : 0.6;
    const dz = Math.abs(b.pos.z - a.pos.z);
    const dy = b.pos.y - handsY;
    if (dz > reach || dy > (wall ? 0.9 : 0.35) || dy < -0.9) return;
    if (!a.isHuman && !wall && Math.random() > this.sk(a).block) {
      a.hitCooldown = 1; // missed the timing
      return;
    }
    if (b.tool && !wall) {
      // Tooled: the ball glances off the hands and flies out behind / wide of the blocker.
      const s2 = this.side(a.team);
      const wide = Math.sign(b.pos.z - a.pos.z) || (Math.random() < 0.5 ? -1 : 1);
      const v = new THREE.Vector3(s2 * rand(4, 7), rand(3.5, 5.5), wide * rand(4.5, 7));
      this.touch(a, "block", v);
      AudioManager.play("impact", 0.6, b.pos);
      if (a.isHuman) getMatch().toast({ kind: "warning", title: "Tooled!", subtitle: "They hit it off your hands" });
      return;
    }
    const other = this.side(this.other(a.team));
    const vel = wall
      ? new THREE.Vector3(other * 1.2, -7, rand(-0.6, 0.6))
      : new THREE.Vector3(other * Math.max(2, Math.abs(b.vel.x) * 0.35), -Math.abs(b.vel.y) * 0.4 - 2, b.vel.z * 0.3 + rand(-1, 1));
    b.pos.x = other * 0.2;
    if (wall) AbilityFx.burst({ x: a.pos.x, y: 0, z: b.pos.z }, VOLLEYBALL_ABILITIES.wall.color, 1.3, true);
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
    const live = this.phase === "rally" || this.phase === "serve";
    // On Fire: keep the hot hand topped up while it lasts.
    for (const a of this.athletes) {
      if (a.onFire <= 0) continue;
      if (live) a.onFire = Math.max(0, a.onFire - dt);
      a.hotHand = Math.max(a.hotHand, 0.5);
    }
    for (const a of this.athletes) if (!a.isHuman && a.ability) this.updateAiAbility(a, dt, live);
    const h = this.human;
    const s = h.ability;
    if (!s) return;
    if (s.left > 0) {
      s.left = Math.max(0, s.left - (s.def.id === "focus" ? realDt : dt));
      if (s.left === 0) {
        s.armed = false;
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
    this.updateSkyJump(s);
    if (s.def.id === "dive" && s.armed && this.phase === "rally") this.tryPancake(h);
    if (live && InputManager.wasPressed("ability")) {
      if (s.ready) this.activate(h);
      else AudioManager.ui_("back");
    }
  }

  // ---------------------------------------------------------------- AI abilities (Settings → Bot abilities)
  private updateAiAbility(a: VAthlete, dt: number, live: boolean) {
    const s = a.ability!;
    if (s.left > 0) {
      s.left = Math.max(0, s.left - dt);
      if (s.left === 0) s.armed = false;
      if (s.def.id === "dive" && s.armed && this.phase === "rally") this.tryPancake(a);
      return;
    }
    if (!live) return;
    s.charge = Math.min(1, s.charge + dt / (s.def.cooldown * 1.35));
    if (!s.ready || Math.random() > 0.04) return;
    const b = this.ball;
    const ours = b.inPlay && b.touchTeam === a.team;
    const theirs = b.inPlay && b.touchTeam !== a.team && b.touchTeam !== null;
    const serving = this.phase === "serve" && this.server === a;
    let go = false;
    switch (s.def.id) {
      case "thunder":
      case "float":
        go = serving || (ours && a.front && a.role !== "setter");
        break;
      case "turbo":
      case "skyspike":
      case "focus":
        go = ours && b.touches <= 1 && a.front && a.role !== "setter";
        break;
      case "perfectset":
        go = ours && b.touches <= 1 && a.role === "setter";
        break;
      case "wall":
        go = theirs && b.touches >= 1 && a.front && Math.abs(a.pos.x) < 2.5;
        break;
      case "dive":
      case "magnet":
        go = theirs;
        break;
    }
    if (go) this.activateAi(a);
  }

  private activateAi(a: VAthlete) {
    const s = a.ability!;
    s.charge = 0;
    s.armed = s.def.kind === "armed";
    s.left = s.def.kind === "instant" ? 0 : s.def.duration;
    a.abilityFlash = 1;
    if (s.def.id === "focus") a.hotHand = 4; // AI Focus: a perfectly placed next attack
    if (a.pos.distanceTo(this.human.pos) < 16) {
      AudioManager.play("impact", 0.3, a.pos);
      AbilityFx.burst(a.pos, s.def.color, 0.8, true);
      getMatch().toast({ kind: a.team === this.human.team ? "info" : "warning", title: `${a.name}: ${s.def.name}` });
    }
  }

  /** Special for an AI attack from an armed / active ability (consumes it). */
  private aiAttackSpecial(a: VAthlete): { special: VBall["special"]; speed: number; wobble: number } {
    const s = a.ability;
    const none = { special: null, speed: 1, wobble: 0 };
    if (!s || !(s.armed || s.active)) return none;
    const use = (special: VBall["special"], speed: number, wobble = 0) => {
      s.armed = false;
      s.left = 0;
      a.abilityFlash = 1;
      return { special, speed, wobble };
    };
    switch (s.def.id) {
      case "thunder":
        return s.armed ? use("thunder", 1.3) : none;
      case "float":
        return s.armed ? use("float", 1, 3.2) : none;
      case "skyspike":
        return s.armed ? use("sky", 1.25) : none;
      case "turbo":
        return use("quick", 1.15);
    }
    return none;
  }

  /** Sky Spike: the first jump while armed becomes a huge, floaty one. */
  private skyJump = false;

  private updateSkyJump(s: NonNullable<VAthlete["ability"]>) {
    const h = this.human;
    if (!this.skyJump && s.def.id === "skyspike" && s.armed && !playerRuntime.grounded && playerRuntime.velocity.y > 1 && playerRuntime.airTime < 0.12) {
      this.skyJump = true;
      AbilityFx.burst(h.pos, s.def.color, 1.1, true);
      playerRuntime.launch = 7.6 * Math.sqrt(h.factors.jumping);
      playerRuntime.gravityScale = 0.42;
      h.abilityFlash = 1;
      AudioManager.play("impact", 0.5);
      CameraEffects.kickFov(6);
    }
    if (!this.skyJump) return;
    const b = this.ball;
    if (b.inPlay && !b.held && b.pos.distanceTo(h.pos) < 4.5) CameraEffects.forceSlow(0.5, 0.15);
    if (playerRuntime.grounded && playerRuntime.velocity.y <= 0) {
      this.skyJump = false;
      playerRuntime.gravityScale = 1;
    }
  }

  /**
   * Pancake Dive: when a ball is about to hit the floor in our court within
   * reach of a dive, throw yourself at it and dig it up to the setter.
   */
  private tryPancake(h: VAthlete) {
    const b = this.ball;
    if (!b.inPlay || b.held || b.vel.y >= 0 || b.pos.y > 0.55) return;
    const s = this.side(h.team);
    if (b.pos.x * s < 0.2 || Math.abs(b.pos.x) > VB_COURT.halfLength + 0.3 || Math.abs(b.pos.z) > VB_COURT.halfWidth + 0.3) return;
    if (b.touchTeam === h.team && b.touches >= 3) return;
    if (b.lastHitter === h && b.touchTeam === h.team && b.lastKind !== "block" && !this.solo(h.team)) return;
    const dx = b.pos.x - h.pos.x;
    const dz = b.pos.z - h.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 7) return;
    const to = new THREE.Vector3(s * 1.6, 2.4, clamp(b.pos.z * 0.5, -3, 3));
    if (this.solo(h.team)) to.set(s * clamp(Math.abs(b.pos.x) - 1, 1, VB_COURT.halfLength - 1), 2.4, clamp(b.pos.z, -3, 3));
    const vel = this.arcVelocity(b.pos.clone().setY(Math.max(b.pos.y, BALL_R + 0.05)), to, 4.6);
    if (!this.touch(h, "pass", vel, {})) return;
    this.consumeArmed(h);
    if (!h.isHuman) {
      h.pos.set(b.pos.x - (dx / (d || 1)) * 0.6, 0, b.pos.z - (dz / (d || 1)) * 0.6);
      if (h.pos.distanceTo(this.human.pos) < 18) {
        AbilityFx.burst(b.pos, VOLLEYBALL_ABILITIES.dive.color, 1, true);
        getMatch().toast({ kind: "info", title: `${h.name}: Pancake!` });
      }
      return;
    }
    if (d > 0.4) {
      const speed = Math.max(0, d - 0.6) / 0.22;
      playerRuntime.dash.set((dx / d) * speed, 0.22, (dz / d) * speed);
    }
    h.abilityFlash = 1;
    CameraEffects.kickFov(10);
    CameraEffects.impulse(0.2);
    AudioManager.play("impact", 0.7, b.pos);
    getMatch().toast({ kind: "streak", title: "Pancake!", subtitle: "Saved off the floor" });
    AbilityFx.burst(b.pos, VOLLEYBALL_ABILITIES.dive.color, 1.2, true);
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
    const awayFromNet = s.def.id === "wall" && Math.abs(a.pos.x) > 1.6;
    if (awayFromNet) getMatch().toast({ kind: "warning", title: s.def.name, subtitle: "Get to the net: it only blocks there" });
    AbilityFx.splash(s.def.id, s.def.name, s.def.tagline, s.def.color);
    AbilityFx.burst(a.pos, s.def.color, 1, true);
    switch (s.def.id) {
      case "focus":
        CameraEffects.forceSlow(0.33, s.def.duration);
        playerRuntime.timeImmune = true;
        break;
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
    this.pathT0 = this.time;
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
        if (b.lastHitter === a && b.touchTeam === t && !b.lastWasBlock && !this.solo(t)) continue; // can't touch twice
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
      if (b.inPlay && (a.airY > 0.15 || this.abilityActive(a, "wall"))) this.tryBlock(a);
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
        const hand = 2.9 * (a.character.appearance.height / 1.75);
        const close = Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) < 1.6;
        const late = close && b.vel.y < 0 && b.pos.y < hand + 0.9 && b.pos.y > this.netTop + 0.2;
        if ((tArrive !== null && tArrive < 0.38 && tArrive > 0.2) || late) {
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
      const max = (d > 0.05 ? Math.min(this.sk(a).move * a.factors.speed * (this.abilityActive(a, "turbo") ? 1.45 : 1), d * 4) : 0) * (this.phase === "point" ? 0.4 : 1);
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
    const shot = a.pose.action;
    if ((shot === "throw" || shot === "catch" || shot === "spike" || shot === "set" || shot === "bump") && a.pose.actionTime > 0.55) a.pose.action = "idle";
    if (shot === "block" && a.airY === 0 && a.pose.actionTime > 0.3) a.pose.action = "idle";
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
    if (b.lastHitter === a && b.touchTeam === a.team && !b.lastWasBlock && !this.solo(a.team)) return;
    if (b.lastTeam === a.team && b.lastKind === "block" && b.lastHitter === a && !this.solo(a.team)) return;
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
    let shank = this.sk(a).shank;
    if (b.special === "thunder") shank += 0.3;
    if (b.special === "float") shank += 0.25;
    if (b.special === "quick") shank += 0.2;
    if (this.abilityActive(a, "magnet")) shank = 0;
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
    let setter: VAthlete | null = this.team(a.team).find((m) => m.role === "setter" && m !== a) ?? null;
    if (!setter) {
      // Whoever is nearest the setting spot (the player only if they are actually near it).
      let best = Infinity;
      for (const m of this.team(a.team)) {
        if (m === a) continue;
        const d = Math.hypot(m.pos.x - s * 1.5, m.pos.z) + (m.isHuman ? 2.5 : 0);
        if (d < best) {
          best = d;
          setter = m;
        }
      }
    }
    const spot = this.solo(a.team)
      ? new THREE.Vector3(s * clamp(Math.abs(a.pos.x) - 1.5, 1.5, 6), 2.3, clamp(a.pos.z, -3, 3))
      : new THREE.Vector3(s * 1.5, 2.3, setter ? clamp(setter.home.z, -3, 3) : 0);
    const e = this.sk(a).passError * passiveMods(a.character).passError;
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
    const lightning = this.abilityActive(h, "turbo");
    if (humanMate && humanClose && (this.callUntil > this.time || lightning || Math.random() < 0.6)) attacker = h;
    if (!attacker) {
      const ai = mates.filter((m) => !m.isHuman);
      const hitters = ai.filter((m) => m.role === "hitter" || m.front);
      const pool = hitters.length ? hitters : ai;
      attacker = pool[Math.floor(Math.random() * pool.length)] ?? (humanMate && humanClose ? h : null);
    }
    if (!attacker && this.solo(a.team)) attacker = a;
    if (!attacker) return this.aiAttack(a);
    const aiPerfect = this.abilityActive(a, "perfectset");
    if (aiPerfect && !attacker.isHuman) attacker.hotHand = 6;
    const perfect = aiPerfect || (attacker.isHuman && (this.abilityActive(h, "perfectset") || this.callUntil > this.time));
    const e = perfect ? 0.1 : this.sk(a).passError * 0.5 * passiveMods(a.character).passError;
    const z = clamp(attacker.isHuman ? attacker.pos.z : attacker.pos.z, -3.6, 3.6);
    const spot = new THREE.Vector3(s * (attacker.isHuman ? clamp(Math.abs(attacker.pos.x) * 0.6, 0.8, 1.6) : 1.0), 2.7, z);
    spot.x += rand(-e, e) * 0.5;
    spot.z += rand(-e, e);
    if (attacker.isHuman) {
      this.callUntil = 0;
      if (this.abilityActive(h, "perfectset")) h.hotHand = 6;
    }
    // Lightning: a low, fast quick set instead of a high ball.
    const quickSet = attacker.isHuman && lightning;
    this.touch(a, "set", this.arcVelocity(b.pos, spot, quickSet ? 3.6 : 4.6), { intended: attacker });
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
    const armedAttack = !!a.ability && (a.ability.armed || a.ability.active) && ["thunder", "skyspike", "turbo"].includes(a.ability.def.id);
    const blocker = canSpike && !hot && !armedAttack ? this.raisedBlocker(opp, b.pos) : null;
    if (blocker && Math.random() < this.sk(a).beatBlock) {
      this.answerBlock(a, blocker);
      return;
    }
    if (canSpike) {
      const fx = this.aiAttackSpecial(a);
      const err = hot || fx.special ? 0 : this.sk(a).spikeError * passiveMods(a.character).aimError;
      if (Math.random() < err) {
        // Error: long or into the net.
        best.x += os * rand(1.5, 3);
        best.z += rand(-2, 2);
      }
      let sp = rand(this.sk(a).spikeSpeed[0], this.sk(a).spikeSpeed[1]) * a.factors.shooting * passiveMods(a.character).power;
      if (hot) sp *= 1.25;
      sp *= fx.speed;
      const vel = !fx.special && Math.random() < this.sk(a).spikeError * 0.5 ? this.driveVelocity(b.pos, best, sp) : this.spikeVelocity(b.pos, best, sp);
      if (vel.y > 1.5) vel.y = 1.5;
      a.hotHand = 0;
      this.touch(a, "spike", vel, { special: fx.special ?? (hot ? "hot" : null), wobble: fx.wobble });
    } else {
      this.touch(a, "over", this.arcVelocity(b.pos, best, Math.max(this.netTop + 1.8, b.pos.y + 1)));
    }
  }

  /** An opponent up at the net in front of the ball (jumping, or The Wall), if any. */
  private raisedBlocker(team: VTeam, at: THREE.Vector3) {
    for (const o of this.team(team)) {
      if (Math.abs(o.pos.x) > 1.5 || Math.abs(o.pos.z - at.z) > 1.4) continue;
      const up = o.isHuman ? !playerRuntime.grounded || this.abilityActive(o, "wall") : o.airY > 0.15 || this.abilityActive(o, "wall");
      if (up) return o;
    }
    return null;
  }

  /** The attacker reads the block: tip it short, roll it deep, or tool it off the hands. */
  private answerBlock(a: VAthlete, blocker: VAthlete) {
    const b = this.ball;
    const os = this.side(this.other(a.team));
    // Go away from the blocker's side of the court.
    const away = blocker.pos.z > b.pos.z ? -1 : blocker.pos.z < b.pos.z ? 1 : Math.random() < 0.5 ? -1 : 1;
    const r = Math.random();
    const wall = this.abilityActive(blocker, "wall");
    if (r < 0.4 || wall) {
      // Tip: soft, just over the hands into the hole behind the block.
      const t = new THREE.Vector3(os * rand(1.4, 2.8), BALL_R, clamp(blocker.pos.z + away * rand(1.2, 2.4), -4, 4));
      this.touch(a, "over", this.arcVelocity(b.pos, t, Math.max(this.netTop + 1.25, b.pos.y + 0.5)));
      if (blocker.isHuman) getMatch().toast({ kind: "info", title: "Tip!", subtitle: "Cover behind your block" });
    } else if (r < 0.65) {
      // Roll shot: high and deep over the block to the far corner.
      const t = new THREE.Vector3(os * rand(6.5, 8.3), BALL_R, clamp(away * rand(2.5, 4), -4, 4));
      this.touch(a, "over", this.arcVelocity(b.pos, t, Math.max(this.netTop + 2.2, b.pos.y + 1)));
    } else {
      // Tool: hard at the outside hand so it deflects out.
      const t = new THREE.Vector3(os * rand(5, 7), BALL_R, clamp(blocker.pos.z - away * 0.35, -4.2, 4.2));
      const sp = rand(this.sk(a).spikeSpeed[0], this.sk(a).spikeSpeed[1]) * a.factors.shooting;
      const vel = this.spikeVelocity(b.pos, t, sp);
      if (vel.y > 1.5) vel.y = 1.5;
      this.touch(a, "spike", vel, { tool: true });
    }
  }

  private aiServe(a: VAthlete) {
    const b = this.ball;
    const os = this.side(this.other(a.team));
    const target = new THREE.Vector3(os * rand(3, 8.2), BALL_R, rand(-3.8, 3.8));
    const error = Math.random() < this.sk(a).serveError;
    if (error) {
      // Serve error: long or wide (rarely the net).
      if (Math.random() < 0.6) target.x = os * rand(9.5, 10.5);
      else target.z = Math.sign(target.z || 1) * rand(4.8, 5.6);
    }
    const ab = a.ability;
    const thunder = !!ab?.armed && ab.def.id === "thunder";
    const float = !!ab?.armed && ab.def.id === "float";
    if ((thunder || float) && ab) {
      ab.armed = false;
      ab.left = 0;
    }
    const vel = thunder
      ? this.serveDrive(b.pos, target, rand(15, 17.5))
      : Math.random() < 0.5 && !float
        ? this.arcVelocity(b.pos, target, this.netTop + rand(2.2, 3.6))
        : this.serveDrive(b.pos, target, rand(11, 14.5));
    this.touch(a, "serve", vel, { special: thunder ? "thunder" : float ? "float" : null, wobble: float ? 4 : 0 });
    this.phase = "rally";
  }

  /** Height at which a ball launched with `vel` crosses the net plane (null if it doesn't). */
  private netCrossY(from: THREE.Vector3, vel: THREE.Vector3) {
    const p = _tp.copy(from);
    const v = _tv.copy(vel);
    for (let i = 0; i < 400; i++) {
      const px = p.x;
      this.integrate(p, v, 1 / 100, 0, 0);
      if (Math.sign(px) !== Math.sign(p.x)) return p.y;
      if (p.y < 0) return null;
    }
    return null;
  }

  /** Flat, fast serve that still clears the tape (lifted just enough if needed). */
  serveDrive(from: THREE.Vector3, to: THREE.Vector3, speed: number) {
    let vel = this.driveVelocity(from, to, speed);
    let y = this.netCrossY(from, vel);
    let apex = this.netTop + 0.6;
    for (let i = 0; i < 12 && (y === null || y < this.netTop + 0.18); i++) {
      vel = this.arcVelocity(from, to, apex);
      y = this.netCrossY(from, vel);
      apex += 0.3;
    }
    return vel;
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

  /** Move the target somewhere new on the far court; it shrinks as you get better. */
  private movePracticeTarget() {
    const t = this.practiceTarget;
    const old = { x: t.x, z: t.z };
    for (let i = 0; i < 12; i++) {
      t.x = 2.2 + Math.random() * 6;
      t.z = (Math.random() * 2 - 1) * 3.4;
      if (Math.hypot(t.x - old.x, t.z - old.z) > 2.5) break;
    }
    t.r = Math.max(0.65, 1.1 - this.practice.bullseyes * 0.06);
    t.pulse = 1;
  }

  private practiceResult(kill: boolean, label: string, bullseye = false) {
    if (this.phase !== "rally") return;
    const p = this.practice;
    const b = this.ball;
    b.inPlay = false;
    const humanSpike = b.lastHitter === this.human || label === "Dug!";
    if (kill) {
      p.streak++;
      p.kills++;
      const pts = 1 + Math.min(4, p.streak - 1) + (b.special ? 1 : 0) + (bullseye ? 3 : 0);
      p.points += pts;
      p.best = Math.max(p.best, p.streak);
      this.human.stats.kills++;
      if (bullseye) {
        p.bullseyes++;
        p.timeLeft += 2;
        this.movePracticeTarget();
        CameraEffects.punch(0.6);
      }
      getMatch().toast({
        kind: "goal",
        title: bullseye ? `BULLSEYE! +${pts}` : `KILL! +${pts}`,
        subtitle: [bullseye ? "+2 s" : "", p.streak > 1 ? `Streak ×${p.streak}` : ""].filter(Boolean).join(" · ") || undefined,
      });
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
  /** Best player on either team. */
  private playerOfTheMatch(): MatchResult["mvp"] {
    let best: VAthlete | null = null;
    let bestScore = 0;
    for (const a of this.athletes) {
      const s = a.stats;
      const v = s.kills * 2 + s.aces * 2 + s.blocks * 2 + s.digs + s.sets * 0.5 - s.errors + (a.isHuman ? 0.01 : 0);
      if (v > bestScore) {
        bestScore = v;
        best = a;
      }
    }
    if (!best) return undefined;
    const s = best.stats;
    const p = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
    const parts: string[] = [];
    if (s.kills) parts.push(p(s.kills, "kill"));
    if (s.aces) parts.push(p(s.aces, "ace"));
    if (s.blocks) parts.push(p(s.blocks, "block"));
    if (s.digs) parts.push(p(s.digs, "dig"));
    if (s.sets && parts.length < 2) parts.push(p(s.sets, "set"));
    return { name: best.name, color: VB_TEAM_COLORS[best.team], line: parts.slice(0, 3).join(" · ") || "Solid all round", isHuman: best.isHuman };
  }

  private finish() {
    const h = this.human;
    const st = h.stats;
    const practice = this.cfg.modeId === "spike-practice";
    const won = practice ? null : this.score[h.team] > this.score[this.other(h.team)];
    const rating = Math.round(Math.max(3, Math.min(10, 6 + st.kills * 0.5 + st.aces * 0.6 + st.blocks * 0.6 + st.digs * 0.25 + st.sets * 0.1 - st.errors * 0.4 + (won ? 0.6 : won === false ? -0.4 : 0))) * 10) / 10;
    let practiceBest = 0;
    let practiceRecord = false;
    if (practice) {
      try {
        practiceBest = Number(localStorage.getItem("modulo-sport.spike-practice.best") ?? 0) || 0;
        practiceRecord = this.practice.points > practiceBest;
        if (practiceRecord) localStorage.setItem("modulo-sport.spike-practice.best", String(this.practice.points));
      } catch {
        /* storage unavailable */
      }
    }
    const result: MatchResult = {
      modeId: this.cfg.modeId,
      score: practice ? [this.practice.points, 0] : [this.score[0], this.score[1]],
      humanTeam: 0,
      stats: getMatch().stats,
      teamShots: [0, 0],
      durationPlayed: this.time,
      rating,
      headline: practice ? (practiceRecord ? `New best · ${this.practice.points} points` : `${this.practice.points} points`) : won ? "Set won!" : "Set lost",
      rows: practice
        ? [
            ["Points", this.practice.points],
            ["Kills", this.practice.kills],
            ["Bullseyes", this.practice.bullseyes],
            ["Spikes", this.practice.attempts],
            ["Kill rate", `${this.practice.attempts ? Math.round((this.practice.kills / this.practice.attempts) * 100) : 0}%`],
            ["Best streak", this.practice.best],
            ["Personal best", Math.max(practiceBest, this.practice.points)],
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
    if (!practice) result.mvp = this.playerOfTheMatch();
    getMatch().patch({ result, phase: "ended" });
    InputManager.exitPointerLock();
    setTimeout(() => {
      // Navigate via the app store lazily to avoid a circular import at module load.
      import("@/stores/appStore").then(({ useApp }) => useApp.getState().go("results"));
    }, 400);
  }

  /** First-person arm poses from the current situation. */
  private updateHands() {
    const h = this.human;
    const b = this.ball;
    fpHands.sleeve = VB_TEAM_COLORS[h.team];
    const ab = h.ability;
    fpHands.glowColor = ab?.def.color ?? "#ffffff";
    fpHands.glow = ab && (ab.armed || ab.active) ? 1 : h.hotHand > 0 ? 0.6 : 0;
    if (h.hotHand > 0 && !(ab?.armed || ab?.active)) fpHands.glowColor = h.onFire > 0 ? "#ff7a1a" : "#ffd23f";
    if (b.held === h) {
      fpHands.grip = b.pos;
      fpHands.gripHand = "left";
      fpHands.base = this.serveCharging ? "charge" : "toss";
      fpHands.charge = this.serveCharge;
      return;
    }
    fpHands.grip = null;
    const hit = this.buttons.hit;
    const pass = this.buttons.pass;
    if (hit.held) {
      fpHands.base = "charge";
      fpHands.charge = playerRuntime.grounded ? 0.4 : 0.4 + hit.charge * 0.6;
    } else if (pass.held) {
      const high = b.inPlay && b.pos.y > h.pos.y + playerRuntime.eyeHeight - 0.25 && this.humanContactDistance() < 2.5;
      fpHands.base = high || (b.touchTeam === h.team && b.touches === 1) ? "set" : "bump";
    } else if (!playerRuntime.grounded && Math.abs(h.pos.x) < 1.5) fpHands.base = "block";
    else fpHands.base = "ready";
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
      charge: Math.round(this.humanCharge * 40) / 40,
      jumpCue: (() => {
        const c = this.jumpCue();
        return c === null || c > 1.2 || c < -0.25 ? -1 : Math.round(c * 50) / 50;
      })(),
      nearBall: canHit,
      hasBall: serving,
    });
    this.updateHands();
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
        abilityFlying: this.skyJump && !playerRuntime.grounded,
      });
    }
    this.uiTimer += dt;
    if (this.uiTimer < 0.1) return;
    this.uiTimer = 0;
    const s = getSettings().bindings;
    const k = (c: string) => c.replace(/^Key/, "").replace("ShiftLeft", "Shift");
    const preview = this.aimPreview;
    const hints: Array<[string, string]> = serving
      ? [[`LMB / ${k(s.shoot)} (hold)`, "Serve — longer = harder"]]
      : preview && preview.kind !== "serve"
        ? [
            ["Release", preview.net ? "Into the net!" : preview.label],
            preview.kind === "hit" ? ["Timing", "Meet the ball at the top of your jump"] : ["Contact", "Play it at the right height, close to you"],
          ]
        : canHit
          ? [
              [`LMB / ${k(s.shoot)}`, spike ? "SPIKE! (top of the jump = hardest)" : "Hit over"],
              [`RMB / ${k(s.pass)}`, spike ? "Tip over the block" : passLabel],
            ]
          : [
              [`LMB / ${k(s.shoot)}`, "Hit · time it to your jump"],
              [`Hold RMB / ${k(s.pass)}`, "Pass where you look · tap = call"],
              [k(s.jump), "Jump / block"],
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
        : { label: `First to ${this.cfg.pointsToWin}`, value: `${this.teamNames[this.servingTeam]} serving` },
      streak: practice ? this.practice.streak : 0,
    });
  }
}

function b_pos_copy(b: VBall, p: THREE.Vector3) {
  b.pos.copy(p);
  b.prev.copy(p);
}
