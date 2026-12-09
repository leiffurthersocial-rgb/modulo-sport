import * as THREE from "three";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { playerRuntime } from "@/game/player/playerRuntime";
import { getMatch } from "@/stores/matchStore";
import { getSettings } from "@/stores/settingsStore";
import { getDebug } from "@/stores/debugStore";
import { AbilityFx } from "@/game/effects/abilityFx";
import { passiveMods } from "@/game/characters/passives";
import type { HandballSim } from "./HandballSim";
import type { Athlete, FlightInfo } from "./handballTypes";
import { clamp, rand } from "./handballMath";

/**
 * Character abilities for handball.
 *
 * Every character has one signature ability (set in the roster:
 * `abilities.handball`). Abilities charge over time and faster through good
 * play, the human fires theirs with the Ability key / button, and AI players
 * use theirs with simple situational heuristics. All tuning lives in
 * HANDBALL_ABILITIES so it can be rebalanced without touching game code.
 */
export type HandballAbilityId = "turbo" | "rocket" | "curve" | "bulldozer" | "blink" | "skyhook" | "magnet" | "playmaker" | "focus";

/** Visual flavour carried by a ball flight. "hot" = hot-hand shot after a Playmaker pass. */
export type FlightSpecial = HandballAbilityId | "hot";

export interface AbilityDef {
  id: HandballAbilityId;
  name: string;
  /** Two-letter glyph for buttons. */
  glyph: string;
  tagline: string;
  description: string;
  /** Seconds from empty to full charge. */
  cooldown: number;
  /** "armed": waits for the next shot · "timed": lasts `duration` · "instant". */
  kind: "armed" | "timed" | "instant";
  duration: number;
  color: string;
  /** HUD line while armed (default "Armed — shoot!"). */
  armedHint?: string;
}

export const HANDBALL_ABILITIES: Record<HandballAbilityId, AbilityDef> = {
  turbo: {
    id: "turbo",
    name: "Turbo",
    glyph: "TU",
    tagline: "Catch me if you can.",
    description: "6 s: +50% top speed, quicker acceleration and free sprinting. Defenders you run past are left standing.",
    cooldown: 18,
    kind: "timed",
    duration: 6,
    color: "#7dff6a",
  },
  rocket: {
    id: "rocket",
    name: "Rocket Arm",
    glyph: "RA",
    tagline: "Next shot is a missile.",
    description: "Arms your next shot: ~45% faster, dead straight, leaves a fire trail. Keepers barely see it.",
    cooldown: 30,
    kind: "armed",
    duration: 12,
    color: "#ff6a2b",
  },
  curve: {
    id: "curve",
    name: "Banana Curve",
    glyph: "BC",
    tagline: "Aim at the corner. It gets there.",
    description: "Arms your next shot: it leaves wide and bends back onto exactly where you aimed, around the keeper. Strafe while shooting to pick the side.",
    cooldown: 18,
    kind: "armed",
    duration: 12,
    color: "#4fd2ff",
  },
  bulldozer: {
    id: "bulldozer",
    name: "Bulldozer",
    glyph: "BD",
    tagline: "Nobody stops you.",
    description: "5 s: +15% speed, unstealable, and defenders in your way get knocked aside.",
    cooldown: 24,
    kind: "timed",
    duration: 5,
    color: "#ffb02e",
  },
  blink: {
    id: "blink",
    name: "Blink",
    glyph: "BL",
    tagline: "Now you see me…",
    description: "Instant 4–5 m dash in your move direction. Defenders right next to you lose their footing.",
    cooldown: 13,
    kind: "instant",
    duration: 0,
    color: "#b6f0ff",
  },
  skyhook: {
    id: "skyhook",
    name: "Sky Hook",
    glyph: "SH",
    tagline: "Fly over the 6 m line.",
    description: "Arms a huge, floaty jump: your next jump flies, with slow motion while you hold the ball. Shots from the air are hard to save.",
    cooldown: 22,
    kind: "armed",
    duration: 15,
    armedHint: "Armed — jump to fly",
    color: "#b89cff",
  },
  magnet: {
    id: "magnet",
    name: "Magnet Hands",
    glyph: "MH",
    tagline: "The ball comes to you.",
    description: "6 s: loose balls and nearby passes bend into your hands, catches never fail, steals almost always work.",
    cooldown: 20,
    kind: "timed",
    duration: 6,
    color: "#ff4fa0",
  },
  playmaker: {
    id: "playmaker",
    name: "Playmaker",
    glyph: "PM",
    tagline: "Make everyone better.",
    description: "7 s: laser-fast perfect passes. Whoever catches one gets a Hot Hand — their next shot is deadly accurate.",
    cooldown: 24,
    kind: "timed",
    duration: 7,
    color: "#ffd23f",
  },
  focus: {
    id: "focus",
    name: "Focus",
    glyph: "FO",
    tagline: "Everyone else slows down.",
    description: "4 s of bullet time: the world moves at a third of the speed, you don't. AI with Focus gets a perfectly placed shot instead.",
    cooldown: 30,
    kind: "timed",
    duration: 4,
    color: "#e9f4ff",
  },
};



export const ABILITY_ORDER: HandballAbilityId[] = ["turbo", "rocket", "curve", "bulldozer", "blink", "skyhook", "magnet", "playmaker", "focus"];

export function handballAbilityFor(characterAbilities: Record<string, string> | undefined, fallbackIndex: number): AbilityDef {
  const id = characterAbilities?.handball as HandballAbilityId | undefined;
  return HANDBALL_ABILITIES[id && id in HANDBALL_ABILITIES ? id : ABILITY_ORDER[fallbackIndex % ABILITY_ORDER.length]];
}

/** Fields every sport's ability definition shares (HUD + charge logic). */
export interface BaseAbilityDef {
  id: string;
  name: string;
  glyph: string;
  tagline: string;
  description: string;
  cooldown: number;
  kind: "armed" | "timed" | "instant";
  duration: number;
  color: string;
  /** HUD line while armed (default "Armed — shoot!"). */
  armedHint?: string;
}

export class AbilityState<D extends BaseAbilityDef = AbilityDef> {
  charge: number;
  /** Seconds left for timed abilities (or armed timeout). */
  left = 0;
  armed = false;
  constructor(readonly def: D, charge = 0.5) {
    this.charge = charge;
  }
  get active() {
    return this.left > 0;
  }
  get ready() {
    return this.charge >= 1 && !this.active;
  }
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export class AbilitySystem {
  constructor(private sim: HandballSim) {}

  /** Turbo: defenders already left behind this activation. */
  private beaten = new Set<Athlete>();

  /** Sky Hook: the armed jump has taken off. */
  skyFlying = false;

  init() {
    for (const a of this.sim.athletes) {
      if (a.role === "keeper" || (!a.isHuman && !getSettings().botAbilities)) {
        a.ability = null;
        continue;
      }
      const def = handballAbilityFor(a.character.abilities, this.sim.athletes.indexOf(a));
      a.ability = new AbilityState(def, a.isHuman ? 0.6 : rand(0.15, 0.55));
    }
  }

  is(a: Athlete | null | undefined, id: HandballAbilityId) {
    return !!a?.ability && a.ability.def.id === id && a.ability.active;
  }

  /** Extra charge for good plays (human-tuned; AI gets a little too). */
  reward(a: Athlete | null | undefined, amount: number) {
    const s = a?.ability;
    if (!s || s.active) return;
    const before = s.charge;
    s.charge = Math.min(1, s.charge + amount * (a!.isHuman ? 1 : 0.5));
    if (a!.isHuman && before < 1 && s.charge >= 1) {
      AudioManager.play("chime", 0.8, undefined, 4);
      getMatch().toast({ kind: "achievement", title: `${s.def.name} ready`, subtitle: `Press ${abilityKeyLabel()} to use` });
    }
  }

  // ---------------------------------------------------------------- frame
  update(dt: number, realDt: number, live: boolean) {
    const sim = this.sim;
    for (const a of sim.athletes) {
      const s = a.ability;
      a.stun = Math.max(0, a.stun - dt);
      a.abilityFlash = Math.max(0, a.abilityFlash - realDt * 1.6);
      if (a.hotHand > 0) a.hotHand = Math.max(0, a.hotHand - dt);
      if (!s) continue;
      // Focus is timed in real seconds (the world is slowed while it runs).
      const step = s.def.id === "focus" && a.isHuman ? realDt : dt;
      if (s.left > 0) {
        s.left = Math.max(0, s.left - step);
        this.whileActive(a, s, dt);
        if (s.left === 0) this.end(a, s);
      } else if (live) {
        const before = s.charge;
        s.charge = Math.min(1, s.charge + dt / (s.def.cooldown * (a.isHuman ? 1 : 1.35)));
        if (a.isHuman && before < 1 && s.charge >= 1) {
          AudioManager.play("chime", 0.8, undefined, 4);
          getMatch().toast({ kind: "achievement", title: `${s.def.name} ready`, subtitle: `Press ${abilityKeyLabel()} to use` });
        }
      }
    }
    if (!live) return;
    const h = sim.human;
    if (getDebug().autoCharge && h.ability && !h.ability.active) h.ability.charge = 1;
    if (InputManager.wasPressed("ability")) {
      if (h.ability?.ready) this.activate(h);
      else if (h.ability) AudioManager.ui_("back");
    }
    for (const a of sim.athletes) if (!a.isHuman && a.ability?.ready) this.aiConsider(a);
  }

  activate(a: Athlete) {
    const s = a.ability;
    if (!s || !s.ready) return false;
    s.charge = 0;
    s.armed = s.def.kind === "armed";
    s.left = s.def.kind === "instant" ? 0 : s.def.duration;
    const sim = this.sim;
    const human = a.isHuman;
    const near = human || a.pos.distanceTo(sim.human.pos) < 14;
    if (near) AudioManager.play("impact", human ? 0.55 : 0.3, human ? undefined : a.pos);
    if (human) {
      CameraEffects.kickFov(5);
      CameraEffects.impulse(0.12);
      AbilityFx.splash(s.def.id, s.def.name, s.def.tagline, s.def.color);
    } else if (near) {
      getMatch().toast({ kind: "info", title: `${a.name}: ${s.def.name}` });
    }
    a.abilityFlash = 1;
    if (near) AbilityFx.burst(a.pos, s.def.color, human ? 1 : 0.8, true);

    switch (s.def.id) {
      case "turbo":
        this.beaten.clear();
        if (human) {
          playerRuntime.staminaFree = true;
          CameraEffects.kickFov(8);
        }
        break;
      case "blink":
        this.blink(a);
        break;
      case "skyhook":
        // Armed: the next jump becomes the sky jump (see whileActive).
        this.skyFlying = false;
        break;
      case "focus":
        if (human) {
          CameraEffects.forceSlow(0.33, s.def.duration);
          playerRuntime.timeImmune = true;
        } else s.armed = true;
        break;
    }
    return true;
  }

  private end(a: Athlete, s: AbilityState) {
    s.armed = false;
    if (!a.isHuman) return;
    if (s.def.id === "turbo") playerRuntime.staminaFree = false;
    if (s.def.id === "skyhook") {
      playerRuntime.gravityScale = 1;
      this.skyFlying = false;
    }
    if (s.def.id === "focus") {
      playerRuntime.timeImmune = false;
      CameraEffects.forceSlow(1, 0);
    }
  }

  private whileActive(a: Athlete, s: AbilityState, dt: number) {
    const sim = this.sim;
    switch (s.def.id) {
      case "turbo": {
        // Slipstream: defenders you blow past lose a step (once each).
        for (const o of sim.opponents(a)) {
          if (o.role === "keeper" || o.isHuman || this.beaten.has(o)) continue;
          if (Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z) > 1.4) continue;
          this.beaten.add(o);
          o.stun = Math.max(o.stun, 0.6);
          o.pose.action = "stagger";
          o.pose.actionTime = 0;
          AbilityFx.burst(o.pos, s.def.color, 0.4);
        }
        break;
      }
      case "bulldozer": {
        // Knock defenders out of the way.
        for (const o of sim.opponents(a)) {
          if (o.role === "keeper" || o.stun > 0) continue;
          const d = Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z);
          if (d > 1.15) continue;
          _v.set(o.pos.x - a.pos.x, 0, o.pos.z - a.pos.z).normalize();
          if (o.isHuman) {
            playerRuntime.dash.set(_v.x * 9, 0.18, _v.z * 9);
            CameraEffects.impulse(0.35);
          } else {
            o.vel.set(_v.x * 6.5, 0, _v.z * 6.5);
            AbilityFx.burst(o.pos, a.ability?.def.color ?? "#ffb02e", 0.45);
            o.stun = 1.1;
            o.pose.action = "stagger";
            o.pose.actionTime = 0;
          }
          AudioManager.play("impact", 0.45, o.pos);
          if (a.isHuman) CameraEffects.impulse(0.15);
        }
        break;
      }
      case "magnet": {
        // Bend loose balls / passes toward the magnet's hands.
        const b = sim.ball;
        if (b.holder || !b.body) break;
        const f = b.flight;
        if (f && f.thrower === a && sim.time - f.startedAt < 0.4) break;
        if (f?.kind === "shot" && f.thrower?.team === a.team) break;
        const chest = _v.set(a.pos.x, a.pos.y + 1.2, a.pos.z);
        const to = _w.copy(chest).sub(b.pos);
        const d = to.length();
        if (d > 6.5 || d < 0.05) break;
        const pull = (1 - d / 6.5) * 34 + 6;
        to.multiplyScalar((pull * dt * b.body.mass()) / d);
        b.body.applyImpulse({ x: to.x, y: to.y + 9.81 * 0.4 * dt * b.body.mass(), z: to.z }, true);
        break;
      }
      case "skyhook": {
        if (!a.isHuman) break;
        if (!this.skyFlying) {
          // Waiting for the take-off: a normal jump becomes the sky jump.
          if (!playerRuntime.grounded && playerRuntime.velocity.y > 1 && playerRuntime.airTime < 0.12) {
            this.skyFlying = true;
            AbilityFx.burst(a.pos, s.def.color, 1.1, true);
            s.armed = false;
            s.left = Math.max(s.left, 3.5);
            playerRuntime.launch = 7.6 * Math.sqrt(a.factors.jumping);
            playerRuntime.gravityScale = 0.42;
            a.abilityFlash = 1;
            AudioManager.play("impact", 0.5);
            CameraEffects.kickFov(6);
          }
          break;
        }
        const airborne = !playerRuntime.grounded || playerRuntime.launch > 0;
        if (airborne && sim.ball.holder === a) CameraEffects.forceSlow(0.5, 0.15);
        // Ends on landing.
        if (playerRuntime.grounded && playerRuntime.velocity.y <= 0 && playerRuntime.launch === 0) s.left = Math.min(s.left, 0.0001);
        break;
      }
    }
  }

  private blink(a: Athlete) {
    const sim = this.sim;
    let dir: THREE.Vector3;
    if (a.isHuman) {
      const m = InputManager.getMove();
      const yaw = playerRuntime.yaw;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const mx = m.x;
      const my = Math.abs(m.x) + Math.abs(m.y) < 0.1 ? 1 : m.y;
      dir = new THREE.Vector3(fx * my + rx * mx, 0, fz * my + rz * mx).normalize();
      playerRuntime.dash.set(dir.x * 21, 0.21, dir.z * 21);
      CameraEffects.kickFov(10);
    } else {
      const g = sim.targetGoal(a.team);
      dir = new THREE.Vector3(g.x - a.pos.x, 0, -a.pos.z * 0.6).normalize();
      a.burst = 0.22;
      a.vel.set(dir.x * 18, 0, dir.z * 18);
    }
    AbilityFx.burst(a.pos, a.ability?.def.color ?? "#b6f0ff", 0.6);
    // Defenders right next to you stumble.
    for (const o of sim.opponents(a)) {
      if (o.role === "keeper" || o.isHuman) continue;
      if (o.pos.distanceTo(a.pos) < 2.2) {
        o.stun = 0.8;
        o.pose.action = "stagger";
        o.pose.actionTime = 0;
      }
    }
    a.carryDistance = Math.max(0, a.carryDistance - 2); // a blink is one step, not three
  }

  // ---------------------------------------------------------------- hooks used by the sim
  speedFactor(a: Athlete) {
    if (this.is(a, "turbo")) return 1.5;
    if (this.is(a, "bulldozer")) return 1.15;
    return 1;
  }

  carryExempt(a: Athlete) {
    return this.is(a, "bulldozer");
  }

  stealImmune(a: Athlete) {
    return this.is(a, "bulldozer");
  }

  catchRadiusFactor(a: Athlete) {
    return (this.is(a, "magnet") ? 2.2 : 1) * passiveMods(a.character).reach;
  }

  catchCertain(a: Athlete) {
    return this.is(a, "magnet");
  }

  stealFactor(a: Athlete) {
    return (this.is(a, "magnet") ? 3 : 1) * passiveMods(a.character).steal;
  }

  /** Modifies a pass before it is thrown. Returns the flight special (for visuals). */
  modifyPass(from: Athlete, to: Athlete, speed: number, error: number): { speed: number; error: number; special: FlightSpecial | null; spin: number } {
    if (this.is(from, "playmaker")) {
      to.hotHand = 6;
      return { speed: speed * 1.6, error: 0, special: "playmaker", spin: 0 };
    }
    if (this.is(to, "playmaker")) to.hotHand = 6; // give-and-go: the ball comes back hot

    return { speed, error, special: null, spin: 0 };
  }

  /**
   * Modifies a shot in place (velocity / spin) and returns flight extras.
   * Called by the sim for every shot.
   */
  modifyShot(a: Athlete, from: THREE.Vector3, vel: THREE.Vector3, spin: THREE.Vector3): { special: FlightSpecial | null; magnusBoost: number; curveAimZ?: number } {
    const s = a.ability;
    vel.multiplyScalar(passiveMods(a.character).power);
    let special: FlightSpecial | null = null;
    let magnusBoost = 1;
    let curveAimZ: number | undefined;
    const consume = () => {
      if (!s) return;
      s.armed = false;
      s.left = 0;
    };
    if (s?.armed && s.def.id === "rocket") {
      const sp = vel.length();
      vel.multiplyScalar(Math.min(34, sp * 1.45) / sp);
      special = "rocket";
      consume();
      if (a.isHuman || a.pos.distanceTo(this.sim.human.pos) < 16) CameraEffects.impulse(a.isHuman ? 0.4 : 0.15);
    } else if (s?.armed && s.def.id === "curve") {
      curveAimZ = this.curve(a, from, vel);
      spin.set(0, spin.y, 0); // visual spin only; the bend is applied by the sim
      magnusBoost = 0;
      special = "curve";
      consume();
    } else if (s?.armed && (s.def.id === "skyhook" || s.def.id === "focus") && !a.isHuman) {
      special = s.def.id;
      consume();
    } else if (a.isHuman && this.is(a, "skyhook") && this.skyFlying && !playerRuntime.grounded) {
      special = "skyhook";
    } else if (a.isHuman && this.is(a, "focus")) {
      special = "focus"; // shooting in bullet time: picked spot, hard to read
    } else if (a.hotHand > 0) {
      special = "hot";
      a.hotHand = 0;
      vel.multiplyScalar(1.15);
    }
    if (special && (a.isHuman || a.pos.distanceTo(this.sim.human.pos) < 20)) {
      const color = special === "hot" ? "#ffd23f" : HANDBALL_ABILITIES[special].color;
      AbilityFx.burst(from, color, 0.7, special === "rocket" || special === "skyhook");
    }
    return { special, magnusBoost, curveAimZ };
  }

  /**
   * Banana Curve: turns the shot outward and returns the z it was aimed at on
   * the goal line; the sim then bends it back so it crosses exactly there. The
   * bow goes away from the keeper (or the way the human strafes), so the
   * keeper, who reads the ball's current line, shifts the wrong way.
   */
  private curve(a: Athlete, from: THREE.Vector3, vel: THREE.Vector3): number | undefined {
    const goal = this.sim.targetGoal(a.team);
    const dx = goal.x - from.x;
    if (Math.abs(vel.x) < 1 || dx * vel.x <= 0) return undefined;
    const aimZ = from.z + (vel.z / vel.x) * dx;
    const keeper = this.sim.athletes.find((k) => k.role === "keeper" && k.team === goal.team);
    const strafe = a.isHuman ? InputManager.getMove().x : 0;
    // Human strafe is screen-relative: "right" while facing +x is +z.
    const strafeZ = strafe * Math.sign(vel.x);
    let side = Math.abs(strafe) > 0.3 ? Math.sign(strafeZ) : Math.sign(aimZ - (keeper?.pos.z ?? 0));
    if (!side) side = Math.random() < 0.5 ? -1 : 1;
    // Launch ~23° outward across the goal; forward speed is kept.
    vel.z += side * Math.abs(vel.x) * 0.42;
    return aimZ;
  }

  /** Multiplier on the keeper's save probability for a flight. */
  saveFactor(f: FlightInfo) {
    return this.specialSaveFactor(f) * passiveMods(f.thrower?.character).keeperSave;
  }

  private specialSaveFactor(f: FlightInfo) {
    switch (f.special) {
      case "rocket":
        return 0.4;
      case "curve":
        return 0.45;
      case "skyhook":
        return 0.5;
      case "hot":
        return 0.55;
      case "focus":
        return 0.6;
      default:
        return 1;
    }
  }

  /** AI shots with a perfect-aim ability skip aim error. */
  aiAimFactor(a: Athlete) {
    const s = a.ability;
    const p = passiveMods(a.character).aimError;
    if (a.hotHand > 0) return 0.15 * p;
    if (s?.armed && (s.def.id === "focus" || s.def.id === "skyhook")) return 0.2 * p;
    return p;
  }

  // ---------------------------------------------------------------- AI usage
  private aiConsider(a: Athlete) {
    const sim = this.sim;
    const s = a.ability!;
    const ball = sim.ball;
    const holding = ball.holder === a;
    if (Math.random() > 0.08) return; // don't fire the instant it's ready
    const g = sim.targetGoal(a.team);
    const distGoal = Math.hypot(g.x - a.pos.x, a.pos.z);
    const nearestOpp = Math.min(...sim.opponents(a).filter((o) => o.role !== "keeper").map((o) => o.pos.distanceTo(a.pos)), 99);
    switch (s.def.id) {
      case "rocket":
      case "curve":
      case "skyhook":
      case "focus":
        if (holding && distGoal < 12) this.activate(a);
        break;
      case "bulldozer":
        if (holding && nearestOpp < 3.2 && distGoal < 16) this.activate(a);
        break;
      case "turbo":
        if (holding && distGoal > 10 && distGoal < 26) this.activate(a);
        break;
      case "blink":
        if (holding && nearestOpp < 2.2) this.activate(a);
        break;
      case "playmaker":
        if (holding && sim.teammates(a).some((m) => m.role === "field" && m.pos.distanceTo(a.pos) < 14)) this.activate(a);
        break;
      case "magnet": {
        const f = ball.flight;
        const threat = !ball.holder && ball.pos.distanceTo(a.pos) < 6 && (!f || f.thrower?.team !== a.team);
        if (threat) this.activate(a);
        break;
      }
    }
  }
}

export function abilityKeyLabel() {
  if (InputManager.touchMode) return "Ability";
  return getSettings().bindings.ability.replace(/^Key/, "").replace(/^Digit/, "");
}

export const clampCharge = (v: number) => clamp(v, 0, 1);
