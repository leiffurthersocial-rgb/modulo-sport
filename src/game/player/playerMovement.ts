import * as THREE from "three";

/**
 * Pure movement model (no physics engine calls) so it can be tuned and
 * reused by future controllers. Produces the desired velocity for this
 * frame; the character controller then resolves collisions.
 */
export interface MovementTuning {
  walkSpeed: number;
  sprintSpeed: number;
  acceleration: number;
  deceleration: number;
  airControl: number;
  gravity: number;
  jumpSpeed: number;
  staminaDrain: number;
  staminaRegen: number;
}

export interface MovementInput {
  x: number; // strafe  (-1 … 1)
  y: number; // forward (-1 … 1)
  sprint: boolean;
  jump: boolean;
  yaw: number;
  speedMultiplier: number;
}

export interface MovementState {
  velocity: THREE.Vector3;
  grounded: boolean;
  sprinting: boolean;
  stamina: number;
  staminaCooldown: number;
  lastFallSpeed: number;
  coyote: number;
}

export function createMovementState(): MovementState {
  return {
    velocity: new THREE.Vector3(),
    grounded: true,
    sprinting: false,
    stamina: 1,
    staminaCooldown: 0,
    lastFallSpeed: 0,
    coyote: 0,
  };
}

const wish = new THREE.Vector3();
const diff = new THREE.Vector3();

export function stepMovement(s: MovementState, t: MovementTuning, input: MovementInput, dt: number) {
  // Stamina
  const canSprint = s.stamina > 0.05 || (s.sprinting && s.stamina > 0);
  s.sprinting = input.sprint && canSprint && s.grounded !== false;
  if (s.sprinting) {
    s.stamina = Math.max(0, s.stamina - t.staminaDrain * dt);
    s.staminaCooldown = 0.9;
  } else {
    s.staminaCooldown = Math.max(0, s.staminaCooldown - dt);
    if (s.staminaCooldown === 0) s.stamina = Math.min(1, s.stamina + t.staminaRegen * dt);
  }

  // Desired horizontal velocity in world space (yaw 0 looks down -z).
  const sin = Math.sin(input.yaw);
  const cos = Math.cos(input.yaw);
  wish.set(-sin * input.y + cos * input.x, 0, -cos * input.y - sin * input.x);
  const inputLen = Math.min(1, wish.length());
  if (inputLen > 1e-3) wish.normalize();
  // Backwards / sideways movement is a little slower, as in real running.
  const backPenalty = input.y < 0 ? 0.75 : 1;
  const topSpeed = (s.sprinting ? t.sprintSpeed : t.walkSpeed) * input.speedMultiplier * backPenalty;
  wish.multiplyScalar(topSpeed * inputLen);

  diff.set(wish.x - s.velocity.x, 0, wish.z - s.velocity.z);
  const accelerating = inputLen > 1e-3 && wish.dot(s.velocity) >= 0;
  const rate = (accelerating ? t.acceleration : t.deceleration) * (s.grounded ? 1 : t.airControl);
  const maxChange = rate * dt;
  const len = diff.length();
  if (len > maxChange) diff.multiplyScalar(maxChange / len);
  s.velocity.x += diff.x;
  s.velocity.z += diff.z;

  // Vertical
  s.coyote = s.grounded ? 0.1 : Math.max(0, s.coyote - dt);
  if (input.jump && s.coyote > 0 && t.jumpSpeed > 0) {
    s.velocity.y = t.jumpSpeed;
    s.grounded = false;
    s.coyote = 0;
  } else if (!s.grounded) {
    s.velocity.y -= t.gravity * dt;
  }
  s.lastFallSpeed = s.velocity.y;
  if (s.velocity.y < -30) s.velocity.y = -30;
}
