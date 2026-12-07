import * as THREE from "three";

/**
 * Mutable, non-React runtime state of the human player. The controller
 * writes it every frame; sport systems (ball possession, AI, HUD) read it.
 * Keeping hot data out of React avoids re-renders at 60–120 Hz.
 */
export interface PlayerRuntimeState {
  /** Feet position. */
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  grounded: boolean;
  eyeHeight: number;
  radius: number;
  sprinting: boolean;
  stamina: number;
  /** Movement disabled (countdowns, celebrations). Looking still works. */
  frozen: boolean;
  /** Extra speed multiplier set by the sport (e.g. holding the ball). */
  speedMultiplier: number;
  /** Rapier collider handle of the player capsule (for filters). */
  colliderHandle: number;
  /** Set by the controller; moves the player instantly. */
  teleport: (position: THREE.Vector3, yaw?: number) => void;
  /** Distance moved on the ground since last reset (used for step counting). */
  odometer: number;
  airTime: number;
  // ---- Ability hooks (written by sport systems, consumed by the controller)
  /** Pending upward launch speed (m/s); applied once, then reset to 0. */
  launch: number;
  /** Gravity multiplier (floaty jumps). */
  gravityScale: number;
  /** Player moves in real time while the world is slowed (Focus). */
  timeImmune: boolean;
  /** Forced horizontal velocity: x/z = velocity, y = seconds remaining. */
  dash: THREE.Vector3;
  /** Sprinting costs no stamina (Turbo). */
  staminaFree: boolean;
}

export const playerRuntime: PlayerRuntimeState = {
  position: new THREE.Vector3(0, 0, 4),
  velocity: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  grounded: true,
  eyeHeight: 1.65,
  radius: 0.32,
  sprinting: false,
  stamina: 1,
  frozen: false,
  speedMultiplier: 1,
  colliderHandle: -1,
  teleport: () => {},
  odometer: 0,
  airTime: 0,
  launch: 0,
  gravityScale: 1,
  timeImmune: false,
  dash: new THREE.Vector3(),
  staminaFree: false,
};

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();

/** Unit look direction (including pitch). */
export function lookDirection(out = new THREE.Vector3()) {
  const cp = Math.cos(playerRuntime.pitch);
  return out.set(-Math.sin(playerRuntime.yaw) * cp, Math.sin(playerRuntime.pitch), -Math.cos(playerRuntime.yaw) * cp);
}

/** Horizontal forward vector. */
export function flatForward(out = new THREE.Vector3()) {
  return out.set(-Math.sin(playerRuntime.yaw), 0, -Math.cos(playerRuntime.yaw));
}

export function eyePosition(out = new THREE.Vector3()) {
  return out.copy(playerRuntime.position).setY(playerRuntime.position.y + playerRuntime.eyeHeight);
}

/** Where the held ball sits in first person (lower right of the view). */
export function handPosition(out = new THREE.Vector3(), raise = 0) {
  eyePosition(out);
  lookDirection(_fwd);
  _right.set(Math.cos(playerRuntime.yaw), 0, -Math.sin(playerRuntime.yaw));
  out.addScaledVector(_fwd, 0.62);
  out.addScaledVector(_right, 0.27 - raise * 0.1);
  out.y -= 0.36 - raise * 0.36;
  return out;
}
