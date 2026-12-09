import { AudioManager, type Vec3Like } from "./AudioManager";

/**
 * Detects hard cuts and stops from successive positions and plays a sneaker
 * squeak. One instance per player (human or AI).
 */
export class SqueakDetector {
  private px = NaN;
  private pz = NaN;
  private vx = 0;
  private vz = 0;
  private cooldown = 0;

  constructor(
    private readonly threshold = 16,
    private readonly chance = 1,
  ) {}

  update(pos: Vec3Like, dt: number, grounded = true, volume = 1) {
    if (dt <= 0) return;
    this.cooldown -= dt;
    if (Number.isNaN(this.px)) {
      this.px = pos.x;
      this.pz = pos.z;
      return;
    }
    const rx = (pos.x - this.px) / dt;
    const rz = (pos.z - this.pz) / dt;
    this.px = pos.x;
    this.pz = pos.z;
    // Teleports / respawns: ignore.
    if (Math.hypot(rx, rz) > 14) {
      this.vx = 0;
      this.vz = 0;
      return;
    }
    // Smooth out frame-timing jitter before differentiating.
    const k = Math.min(1, dt * 22);
    const vx = this.vx + (rx - this.vx) * k;
    const vz = this.vz + (rz - this.vz) * k;
    const acc = Math.hypot(vx - this.vx, vz - this.vz) / dt;
    const fast = Math.max(Math.hypot(vx, vz), Math.hypot(this.vx, this.vz));
    this.vx = vx;
    this.vz = vz;
    if (grounded && this.cooldown <= 0 && fast > 3 && acc > this.threshold && Math.random() < this.chance) {
      this.cooldown = 0.45 + Math.random() * 0.3;
      AudioManager.play("squeak", Math.min(1, acc / 40) * volume, pos);
    }
  }
}
