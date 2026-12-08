import * as THREE from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { playerRuntime } from "@/game/player/playerRuntime";
import { CharacterRegistry, attributeFactors } from "@/game/characters/CharacterRegistry";
import { createPose, type AvatarAction, type AvatarPose } from "@/game/characters/CharacterAvatar";
import type { CharacterDefinition } from "@/game/characters/characterTypes";
import { getMatch, type MatchResult } from "@/stores/matchStore";
import { getSettings } from "@/stores/settingsStore";
import { getDebug } from "@/stores/debugStore";
import { roster } from "@/data/characters/roster";
import { fpHands, handsPlay, type HandPose } from "@/game/player/fpHands";
import type { Difficulty } from "../handball/handballRules";
import { angleDiff, clamp, rand, yawTowards } from "../handball/handballMath";
import { FIGHT_RULES } from "./index";

/**
 * 1v1 boxing. The human is the first-person player (PlayerController moves
 * them); the opponent is an AI fighter. Every strike has a wind-up (when it
 * can be countered and, for the AI, when it can be read), a hit moment and a
 * recovery. Hits are checked by reach and facing; blocks (from the front)
 * take most of the damage, slips give a moment of invulnerability. Punches
 * only: no kicks, no grappling.
 */

export type FightMove = "jab" | "cross" | "hook";

interface MoveDef {
  /** Seconds until the strike lands. */
  windup: number;
  /** Seconds after landing before the next action. */
  recovery: number;
  /** Max centre-to-centre distance that still connects (m). */
  reach: number;
  damage: number;
  /** Hit stun on the target (s). */
  stun: number;
  /** Knockback speed (m/s). */
  knock: number;
  /** Share of the damage that goes through a block. */
  chip: number;
  hands: HandPose;
  avatar: AvatarAction;
  label: string;
}

export const MOVES: Record<FightMove, MoveDef> = {
  jab: { windup: 0.1, recovery: 0.18, reach: 1.3, damage: 5, stun: 0.22, knock: 0.3, chip: 0.1, hands: "jab", avatar: "jab", label: "Jab" },
  cross: { windup: 0.15, recovery: 0.26, reach: 1.35, damage: 8, stun: 0.3, knock: 0.55, chip: 0.12, hands: "cross", avatar: "cross", label: "Cross" },
  hook: { windup: 0.24, recovery: 0.4, reach: 1.15, damage: 14, stun: 0.55, knock: 2.4, chip: 0.3, hands: "hook", avatar: "hook", label: "Hook" },
};

/** Punch presses within this window alternate jab → cross. */
const COMBO_WINDOW = 0.55;
const SLIP_TIME = 0.28;
const SLIP_COOLDOWN = 0.9;

interface FightSkill {
  /** Chance to read a strike and block it. */
  block: number;
  /** Chance to slip back instead (when not blocking). */
  slip: number;
  /** Seconds between attack attempts. */
  pause: [number, number];
  /** AI wind-ups are slower than yours so you can see them coming. */
  windup: number;
  /** Multiplier on AI damage. */
  damage: number;
  /** Chance to throw a follow-up strike. */
  combo: number;
  move: number;
}

const SKILL: Record<Difficulty, FightSkill> = {
  easy: { block: 0.2, slip: 0.05, pause: [1.2, 2.2], windup: 1.6, damage: 0.7, combo: 0.2, move: 2.4 },
  normal: { block: 0.35, slip: 0.1, pause: [0.85, 1.6], windup: 1.35, damage: 0.85, combo: 0.4, move: 2.9 },
  hard: { block: 0.5, slip: 0.18, pause: [0.55, 1.15], windup: 1.15, damage: 1, combo: 0.6, move: 3.3 },
};

export interface FightStats {
  thrown: number;
  landed: number;
  hooksLanded: number;
  blocked: number;
  counters: number;
  damage: number;
  knockouts: number;
}

const emptyStats = (): FightStats => ({ thrown: 0, landed: 0, hooksLanded: 0, blocked: 0, counters: 0, damage: 0, knockouts: 0 });

export interface Fighter {
  id: string;
  name: string;
  character: CharacterDefinition;
  isHuman: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  factors: ReturnType<typeof attributeFactors>;
  hp: number;
  move: FightMove | null;
  moveT: number;
  moveResolved: boolean;
  /** Wind-up length of the current move (AI wind-ups are stretched). */
  moveWindup: number;
  stun: number;
  blocking: boolean;
  slipLeft: number;
  slipCooldown: number;
  /** Combo position (0 jab, 1 cross) and when the last punch was thrown. */
  comboStep: number;
  lastStrikeAt: number;
  lastComboAt: number;
  pose: AvatarPose;
  body: RapierRigidBody | null;
  stats: FightStats;
  // AI
  nextAttack: number;
  guardUntil: number;
  strafe: number;
  strafeUntil: number;
  /** Planned follow-up strike. */
  queued: FightMove | null;
}

type Phase = "countdown" | "live" | "roundEnd" | "ended";

const _v = new THREE.Vector3();
const _f = new THREE.Vector3();

export class FightSim {
  readonly human: Fighter;
  readonly opponent: Fighter;
  readonly skill: FightSkill;
  phase: Phase = "countdown";
  phaseTimer = 3;
  round = 1;
  roundClock = FIGHT_RULES.roundSeconds;
  /** Rounds won [human, opponent]. */
  rounds: [number, number] = [0, 0];
  time = 0;
  private hurt = 0;
  private callout = "";
  private calloutLeft = 0;
  private uiTimer = 0;
  private roundWinner: Fighter | null = null;

  constructor(readonly cfg: { difficulty: Difficulty; humanCharacterId: string; opponentId?: string }) {
    this.skill = SKILL[cfg.difficulty];
    const human = CharacterRegistry.get(cfg.humanCharacterId);
    const others = roster.filter((c) => c.id !== human.id);
    const opp = (cfg.opponentId && others.find((c) => c.id === cfg.opponentId)) || others[Math.floor(Math.random() * others.length)] || human;
    this.human = this.createFighter(human, true);
    this.opponent = this.createFighter(opp, false);
    getMatch().reset();
    getMatch().patch({
      teamNames: [human.name, opp.name],
      teamColors: [human.appearance.primaryColor, opp.appearance.primaryColor],
      abilityName: "",
      abilityGlyph: "",
      timed: true,
      clock: FIGHT_RULES.roundSeconds,
      actionLabels: { primary: "Punch", pass: "Hook", jump: "Block" },
    });
    this.resetRound();
  }

  private createFighter(character: CharacterDefinition, isHuman: boolean): Fighter {
    return {
      id: isHuman ? "human" : `fighter-${character.id}`,
      name: character.name,
      character,
      isHuman,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0,
      factors: attributeFactors(character.attributes),
      hp: 100,
      move: null,
      moveT: 0,
      moveResolved: false,
      moveWindup: 0,
      stun: 0,
      blocking: false,
      slipLeft: 0,
      slipCooldown: 0,
      comboStep: 0,
      lastStrikeAt: -9,
      lastComboAt: -9,
      pose: createPose(),
      body: null,
      stats: emptyStats(),
      nextAttack: 0,
      guardUntil: 0,
      strafe: 1,
      strafeUntil: 0,
      queued: null,
    };
  }

  /** Corners: you on the left (facing +x), the opponent on the right. */
  get humanSpawn() {
    return new THREE.Vector3(-2, 0, 0);
  }

  private resetRound() {
    for (const f of [this.human, this.opponent]) {
      f.hp = 100;
      f.move = null;
      f.stun = 0;
      f.blocking = false;
      f.slipLeft = 0;
      f.comboStep = 0;
      f.queued = null;
      f.pose.action = "idle";
      f.pose.actionTime = 0;
    }
    this.opponent.pos.set(2, 0, 0);
    this.opponent.vel.set(0, 0, 0);
    this.opponent.yaw = Math.PI / 2;
    this.opponent.nextAttack = this.time + 1.2;
    this.roundClock = FIGHT_RULES.roundSeconds;
    this.phase = "countdown";
    this.phaseTimer = 3;
    this.roundWinner = null;
  }

  placeHuman() {
    playerRuntime.teleport(this.humanSpawn, -Math.PI / 2);
  }

  // ---------------------------------------------------------------- frame
  update(dt: number, realDt: number) {
    this.time += dt;
    this.syncHuman();
    switch (this.phase) {
      case "countdown": {
        const before = Math.ceil(this.phaseTimer);
        this.phaseTimer -= realDt;
        if (Math.ceil(this.phaseTimer) !== before && this.phaseTimer > 0) AudioManager.ui_("tick");
        getMatch().patch({ phase: "countdown", countdown: Math.ceil(this.phaseTimer) });
        if (this.phaseTimer <= 0) {
          this.phase = "live";
          AudioManager.whistle("short");
          getMatch().patch({ phase: "live", countdown: 0 });
          getMatch().toast({ kind: "info", title: `Round ${this.round}`, subtitle: "Fight!" });
        }
        break;
      }
      case "live":
        this.roundClock -= dt;
        if (this.roundClock <= 0) this.endRound(null);
        break;
      case "roundEnd":
        this.phaseTimer -= realDt;
        if (this.phaseTimer <= 0) this.nextRound();
        break;
      case "ended":
        break;
    }

    const live = this.phase === "live";
    for (const f of [this.human, this.opponent]) this.tickFighter(f, dt, live);
    if (live) {
      this.humanInput();
      if (!getDebug().aiFrozen) this.updateAI(dt);
    }
    this.moveOpponent(dt);
    this.updateHands();
    this.calloutLeft = Math.max(0, this.calloutLeft - realDt);
    this.publish(realDt);
  }

  private syncHuman() {
    const h = this.human;
    h.pos.copy(playerRuntime.position);
    h.vel.copy(playerRuntime.velocity);
    h.yaw = playerRuntime.yaw;
    playerRuntime.frozen = this.phase !== "live" || h.stun > 0.25;
    // A ring, not a pitch: no flat-out sprinting, slower while striking or guarding.
    let k = playerRuntime.sprinting ? 0.72 : 0.9;
    if (h.blocking) k *= 0.55;
    if (h.move) k *= 0.6;
    playerRuntime.speedMultiplier = k;
  }

  private tickFighter(f: Fighter, dt: number, live: boolean) {
    f.stun = Math.max(0, f.stun - dt);
    f.slipLeft = Math.max(0, f.slipLeft - dt);
    f.slipCooldown = Math.max(0, f.slipCooldown - dt);
    f.pose.actionTime += dt;
    if (f.move) {
      f.moveT += dt;
      const m = MOVES[f.move];
      if (!f.moveResolved && f.moveT >= f.moveWindup) {
        f.moveResolved = true;
        if (live) this.resolve(f, f.move);
      }
      if (f.moveT >= f.moveWindup + m.recovery) {
        f.move = null;
        if (f.queued && live && f.stun === 0) {
          const q = f.queued;
          f.queued = null;
          this.startMove(f, q);
        }
      }
    }
    // Pose: strikes, hit reactions, knockouts and celebrations play out;
    // otherwise guard (blocking) or plain footwork.
    const a = f.pose.action;
    const busy = a === "ko" || a === "celebrate" || !!f.move || (a === "hit" && f.pose.actionTime < 0.4);
    if (!busy) {
      const want: AvatarAction = f.blocking ? "guard" : "idle";
      if (a !== want) {
        f.pose.action = want;
        f.pose.actionTime = 0;
      }
    }
    f.pose.speed = Math.hypot(f.vel.x, f.vel.z);
  }

  // ---------------------------------------------------------------- strikes
  private canAct(f: Fighter) {
    return this.phase === "live" && f.hp > 0 && f.stun === 0 && !f.move;
  }

  private startMove(f: Fighter, move: FightMove) {
    const m = MOVES[f.move = move];
    f.moveT = 0;
    f.moveResolved = false;
    // Agile fighters strike a little quicker; the AI telegraphs.
    f.moveWindup = (m.windup / Math.sqrt(f.factors.agility)) * (f.isHuman ? 1 : this.skill.windup);
    f.blocking = false;
    f.lastStrikeAt = this.time;
    f.stats.thrown++;
    f.pose.action = m.avatar;
    f.pose.actionTime = 0;
    if (f.isHuman) handsPlay(m.hands, f.moveWindup + 0.16);
    const near = f.isHuman || f.pos.distanceTo(this.human.pos) < 12;
    if (near) AudioManager.play("throw", move === "hook" ? 0.45 : 0.25, f.isHuman ? undefined : f.pos);
    // The defender may read it (AI only; you read the AI's wind-ups yourself).
    if (f.isHuman) this.aiReact(this.opponent, move);
  }

  private forward(f: Fighter, out: THREE.Vector3) {
    return out.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw));
  }

  /** The strike lands (or not) at the end of the wind-up. */
  private resolve(a: Fighter, move: FightMove) {
    const b = a === this.human ? this.opponent : this.human;
    const m = MOVES[move];
    const to = _v.set(b.pos.x - a.pos.x, 0, b.pos.z - a.pos.z);
    const dist = to.length();
    to.divideScalar(dist || 1);
    const facing = this.forward(a, _f).dot(to);
    const reach = m.reach * (0.95 + 0.05 * a.factors.agility);
    if (dist > reach || facing < (a.isHuman ? 0.7 : 0.6) || b.hp <= 0) return; // whiff
    if (b.slipLeft > 0) {
      this.say(b.isHuman ? "Slipped!" : `${b.name} slipped it`);
      return;
    }
    // Power from the shooting attribute (arm / leg power), AI scaled by difficulty.
    let dmg = m.damage * Math.pow(a.factors.shooting, 1.3) * (a.isHuman ? 1 : this.skill.damage);
    const bFacing = this.forward(b, _f).dot(to) * -1; // b looking back at a
    if (b.blocking && bFacing > 0.35) {
      dmg *= m.chip;
      b.hp = Math.max(0, b.hp - dmg);
      b.stun = move === "hook" ? 0.12 : 0;
      this.push(b, to, m.knock * 0.35);
      b.stats.blocked++;
      AudioManager.play("catch", 0.7, b.isHuman ? undefined : b.pos);
      if (b.isHuman) {
        CameraEffects.impulse(0.06);
        this.say("Blocked");
      } else this.say(`${b.name} blocks`);
      if (b.hp <= 0) this.knockout(a, b);
      return;
    }
    let counter = false;
    if (b.move && !b.moveResolved) {
      // Caught them winding up: their strike is cancelled and this one hurts more.
      counter = true;
      dmg *= 1.35;
      b.move = null;
      b.queued = null;
      a.stats.counters++;
    }
    // A hook straight after a jab–cross is the finisher.
    const combo = move === "hook" && a.comboStep >= 1 && this.time - a.lastComboAt < COMBO_WINDOW + 0.3 ? 1.2 : 1;
    dmg *= combo;
    b.hp = Math.max(0, b.hp - dmg);
    b.stun = Math.max(b.stun, m.stun * (counter ? 1.4 : 1));
    b.move = null;
    b.blocking = false;
    b.pose.action = "hit";
    b.pose.actionTime = 0;
    this.push(b, to, m.knock * (counter ? 1.3 : 1));
    a.stats.landed++;
    if (move === "hook") a.stats.hooksLanded++;
    a.stats.damage += dmg;
    const heavy = move === "hook" || counter;
    AudioManager.play("impact", heavy ? 0.9 : 0.55, b.isHuman ? undefined : b.pos);
    if (b.isHuman) {
      this.hurt++;
      CameraEffects.impulse(0.18 + dmg * 0.025);
      CameraEffects.kickFov(-2 - dmg * 0.15);
      handsPlay("hurt", 0.3);
      if (counter) this.say("Countered!");
    } else {
      CameraEffects.impulse(heavy ? 0.12 : 0.05);
      if (counter) this.say("Counter!");
      else if (combo > 1) this.say("Combo!");
    }
    if (b.hp <= 0) this.knockout(a, b);
  }

  private push(f: Fighter, dir: THREE.Vector3, speed: number) {
    if (f.isHuman) playerRuntime.dash.set(dir.x * speed * 2.2, 0.14, dir.z * speed * 2.2);
    else f.vel.set(dir.x * speed * 2.2, 0, dir.z * speed * 2.2);
  }

  private knockout(winner: Fighter, loser: Fighter) {
    loser.pose.action = "ko";
    loser.pose.actionTime = 0;
    loser.stun = 99;
    winner.stats.knockouts++;
    if (getSettings().slowMotionGoals) CameraEffects.slowMotion(0.3, 0.9);
    this.endRound(winner, true);
  }

  private say(text: string) {
    this.callout = text;
    this.calloutLeft = 1.1;
  }

  // ---------------------------------------------------------------- rounds
  private endRound(winner: Fighter | null, ko = false) {
    if (this.phase !== "live") return;
    const h = this.human;
    const o = this.opponent;
    if (!winner && h.hp !== o.hp) winner = h.hp > o.hp ? h : o;
    this.roundWinner = winner;
    if (winner) this.rounds[winner === h ? 0 : 1]++;
    AudioManager.whistle(ko ? "long" : "double");
    if (winner) {
      winner.pose.action = "celebrate";
      winner.pose.actionTime = 0;
    }
    const title = ko ? "KNOCKOUT!" : winner ? "Time!" : "Draw round";
    const subtitle = winner ? `${winner === h ? "You win" : `${winner.name} wins`} round ${this.round}` : "Nobody takes it";
    getMatch().toast({ kind: winner === h ? "goal" : "info", title, subtitle });
    if (winner === h) AudioManager.applause(0.6);
    const need = Math.floor(FIGHT_RULES.rounds / 2) + 1;
    const done = this.rounds[0] >= need || this.rounds[1] >= need || this.round >= FIGHT_RULES.rounds;
    this.phase = done ? "ended" : "roundEnd";
    this.phaseTimer = 3;
    getMatch().patch({ phase: "stoppage" });
    if (done) setTimeout(() => this.finish(), 2600);
  }

  private nextRound() {
    this.round++;
    this.resetRound();
    this.placeHuman();
    InputManager.reset();
  }

  private finish() {
    const h = this.human;
    const st = h.stats;
    const won = this.rounds[0] > this.rounds[1] || (this.rounds[0] === this.rounds[1] && st.damage > this.opponent.stats.damage);
    const acc = st.thrown ? st.landed / st.thrown : 0;
    const rating = Math.round(clamp(5.5 + this.rounds[0] * 1.2 - this.rounds[1] * 0.6 + acc * 2 + st.counters * 0.2 + st.knockouts * 0.8, 3, 10) * 10) / 10;
    const result: MatchResult = {
      modeId: "match",
      score: [this.rounds[0], this.rounds[1]],
      humanTeam: 0,
      stats: getMatch().stats,
      teamShots: [st.thrown, this.opponent.stats.thrown],
      durationPlayed: this.time,
      rating,
      headline: won ? `You beat ${this.opponent.name}!` : `${this.opponent.name} wins`,
      rows: [
        ["Rounds won", `${this.rounds[0]} – ${this.rounds[1]}`],
        ["Strikes landed", `${st.landed} / ${st.thrown}`],
        ["Accuracy", `${Math.round(acc * 100)}%`],
        ["Hooks landed", st.hooksLanded],
        ["Counters", st.counters],
        ["Strikes blocked", st.blocked],
        ["Damage dealt", Math.round(st.damage)],
        ["Knockouts", st.knockouts],
      ],
    };
    getMatch().patch({ result, phase: "ended" });
    InputManager.exitPointerLock();
    setTimeout(() => {
      import("@/stores/appStore").then(({ useApp }) => useApp.getState().go("results"));
    }, 300);
  }

  // ---------------------------------------------------------------- human
  private humanInput() {
    const h = this.human;
    h.blocking = InputManager.isDown("jump") && !h.move && h.stun === 0;
    // Slip: tap sprint while moving.
    if (InputManager.wasPressed("sprint") && h.slipCooldown === 0 && h.stun === 0) {
      const m = InputManager.getMove();
      if (Math.abs(m.x) + Math.abs(m.y) > 0.2) {
        const yaw = playerRuntime.yaw;
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        const d = _v.set(fx * m.y + rx * m.x, 0, fz * m.y + rz * m.x).normalize();
        const sp = 8 * Math.sqrt(h.factors.agility);
        playerRuntime.dash.set(d.x * sp, 0.16, d.z * sp);
        h.slipLeft = SLIP_TIME;
        h.slipCooldown = SLIP_COOLDOWN;
        CameraEffects.kickFov(4);
      }
    }
    if (InputManager.wasPressed("primary")) {
      // Straights alternate jab → cross while you keep pressing.
      const chain = this.time - h.lastComboAt < COMBO_WINDOW + (h.move ? 0.4 : 0);
      const step = chain ? 1 - h.comboStep : 0;
      const move: FightMove = step === 0 ? "jab" : "cross";
      if (this.canAct(h)) {
        h.comboStep = step;
        h.lastComboAt = this.time;
        this.startMove(h, move);
      } else if (h.move && h.moveResolved && !h.queued) {
        // Buffer the next punch during recovery.
        h.queued = move;
        h.comboStep = step;
        h.lastComboAt = this.time;
      }
    }
    if (InputManager.wasPressed("pass")) {
      if (this.canAct(h)) this.startMove(h, "hook");
      else if (h.move && h.moveResolved && !h.queued) h.queued = "hook";
    }
  }

  private updateHands() {
    const h = this.human;
    fpHands.base = this.phase === "countdown" || h.hp <= 0 ? "low" : h.blocking ? "cover" : "guard";
    fpHands.sleeve = h.character.appearance.primaryColor;
  }

  // ---------------------------------------------------------------- AI
  /** The AI sees your strike coming and may block or slip it. */
  private aiReact(o: Fighter, move: FightMove) {
    if (getDebug().aiFrozen || o.stun > 0 || o.move || o.hp <= 0) return;
    const d = o.pos.distanceTo(this.human.pos);
    if (d > MOVES[move].reach + 0.15) return; // a whiff from range isn't worth reacting to
    // Slower punches are easier to read.
    const read = move === "hook" ? 1.35 : 1;
    if (Math.random() < this.skill.block * read) {
      o.blocking = true;
      o.guardUntil = this.time + rand(0.45, 0.8);
    } else if (Math.random() < this.skill.slip * read) {
      const away = _v.set(o.pos.x - this.human.pos.x, 0, o.pos.z - this.human.pos.z).normalize();
      o.vel.set(away.x * 6, 0, away.z * 6);
      o.slipLeft = SLIP_TIME;
    }
  }

  private updateAI(dt: number) {
    const o = this.opponent;
    const h = this.human;
    if (o.hp <= 0) return;
    if (o.blocking && this.time > o.guardUntil) o.blocking = false;
    const dist = Math.hypot(h.pos.x - o.pos.x, h.pos.z - o.pos.z);
    // Turn to face the player.
    const want = yawTowards(o.pos, h.pos);
    o.yaw += angleDiff(want, o.yaw) * Math.min(1, dt * (o.move ? 4 : 9));
    if (!this.canAct(o) || h.hp <= 0) return;
    // Hurt and outmatched: cover up sometimes.
    if (h.move && !h.moveResolved && !o.blocking && Math.random() < dt * 0.6 * this.skill.block) {
      o.blocking = true;
      o.guardUntil = this.time + 0.5;
    }
    if (o.blocking) return;
    const facing = Math.abs(angleDiff(want, o.yaw)) < 0.5;
    if (!facing) return;
    // In close, fire back between planned attacks now and then.
    const close = dist < MOVES.cross.reach - 0.1 && Math.random() < dt * 1.4 * (0.5 + this.skill.combo);
    if (this.time < o.nextAttack && !close) return;
    if (dist > MOVES.hook.reach - 0.05) return;
    const move: FightMove = Math.random() < 0.5 ? "jab" : Math.random() < 0.6 ? "cross" : "hook";
    this.startMove(o, move);
    if (move !== "hook" && Math.random() < this.skill.combo) o.queued = move === "jab" ? "cross" : "hook";
    o.nextAttack = this.time + rand(this.skill.pause[0], this.skill.pause[1]);
  }

  /** Footwork: close in to strike, step out to rest, circle the player. */
  private moveOpponent(dt: number) {
    const o = this.opponent;
    const h = this.human;
    const half = FIGHT_RULES.ringHalf - 0.45;
    const to = _v.set(h.pos.x - o.pos.x, 0, h.pos.z - o.pos.z);
    const dist = to.length() || 1;
    to.divideScalar(dist);
    const target = new THREE.Vector3();
    if (this.phase === "live" && o.stun === 0 && o.hp > 0 && !getDebug().aiFrozen) {
      const attacking = this.time > o.nextAttack - 0.35;
      // Rest just outside punching range, step in to strike.
      const want = attacking ? 1.0 : o.hp < 35 ? 2.2 : 1.85;
      if (this.time > o.strafeUntil) {
        o.strafe = Math.random() < 0.5 ? -1 : 1;
        o.strafeUntil = this.time + rand(1, 2.5);
      }
      const radial = clamp(dist - want, -1, 1);
      target.set(to.x * radial - to.z * o.strafe * 0.45, 0, to.z * radial + to.x * o.strafe * 0.45);
      const sp = this.skill.move * o.factors.speed * (o.move ? 0.4 : o.blocking ? 0.5 : 1);
      if (target.lengthSq() > 1) target.normalize();
      target.multiplyScalar(sp);
    }
    // Knockback / slips decay into footwork.
    const k = Math.min(1, dt * (o.slipLeft > 0 || o.stun > 0 ? 4 : 8));
    o.vel.lerp(target, k);
    o.pos.addScaledVector(o.vel, dt);
    // Stay in the ring and out of the player.
    o.pos.x = clamp(o.pos.x, -half, half);
    o.pos.z = clamp(o.pos.z, -half, half);
    const gap = Math.hypot(o.pos.x - h.pos.x, o.pos.z - h.pos.z);
    if (gap < 0.7) {
      const p = _f.set(o.pos.x - h.pos.x, 0, o.pos.z - h.pos.z).normalize().multiplyScalar(0.7 - gap);
      o.pos.add(p);
    }
    o.body?.setNextKinematicTranslation({ x: o.pos.x, y: o.pos.y, z: o.pos.z });
  }

  // ---------------------------------------------------------------- UI
  private publish(dt: number) {
    this.uiTimer += dt;
    if (this.uiTimer < 0.05) return;
    this.uiTimer = 0;
    const m = getMatch();
    const h = this.human;
    const o = this.opponent;
    const s = getSettings().bindings;
    const k = (c: string) => c.replace(/^Key/, "").replace("ShiftLeft", "Shift");
    m.patch({
      score: m.score[0] === this.rounds[0] && m.score[1] === this.rounds[1] ? m.score : [this.rounds[0], this.rounds[1]],
      clock: Math.max(0, this.roundClock),
      stamina: playerRuntime.stamina,
      modeInfo: { label: `Round ${this.round} / ${FIGHT_RULES.rounds}`, value: this.phase === "roundEnd" ? "Next round…" : "" },
      customHints: [
        [`LMB / ${k(s.shoot)}`, "Jab → cross"],
        [`RMB / ${k(s.pass)}`, "Hook"],
        [`Hold ${k(s.jump)}`, "Block"],
        [`${k(s.sprint)} + move`, "Slip"],
      ],
      fight: {
        hp: [Math.ceil(h.hp), Math.ceil(o.hp)],
        names: [h.name, o.name],
        colors: [h.character.appearance.primaryColor, o.character.appearance.primaryColor],
        hurt: this.hurt,
        callout: this.calloutLeft > 0 ? this.callout : "",
      },
    });
  }

  // ---------------------------------------------------------------- debug
  debugOpponentStrike(move: FightMove) {
    const o = this.opponent;
    o.move = null;
    o.stun = 0;
    this.startMove(o, move);
  }
}
