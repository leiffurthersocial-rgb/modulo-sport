import * as THREE from "three";

export const GRAVITY = 9.81;

/**
 * Launch velocity that reaches `to` from `from` with the given horizontal
 * speed under gravity (ignores drag — damping is small).
 */
export function ballisticVelocity(from: THREE.Vector3, to: THREE.Vector3, horizontalSpeed: number, out = new THREE.Vector3()) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.max(0.01, Math.hypot(dx, dz));
  const t = dist / horizontalSpeed;
  const vy = (to.y - from.y + 0.5 * GRAVITY * t * t) / t;
  return out.set((dx / dist) * horizontalSpeed, vy, (dz / dist) * horizontalSpeed);
}

/** Predicts where a ball crosses the plane x = planeX. Returns null if it never does. */
export function crossingAtPlane(pos: THREE.Vector3, vel: THREE.Vector3, planeX: number) {
  if (Math.abs(vel.x) < 0.1) return null;
  const t = (planeX - pos.x) / vel.x;
  if (t < 0 || t > 3) return null;
  return { t, y: pos.y + vel.y * t - 0.5 * GRAVITY * t * t, z: pos.z + vel.z * t };
}

export function angleDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Yaw (camera convention: 0 looks down -z) that faces from a to b. */
export function yawTowards(from: THREE.Vector3, to: THREE.Vector3) {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
