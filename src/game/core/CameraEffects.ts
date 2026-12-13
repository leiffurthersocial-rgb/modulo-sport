import { getSettings } from "@/stores/settingsStore";
import { getDebug } from "@/stores/debugStore";

/**
 * Camera feedback: short shake impulses ("trauma"), FOV kicks and a global
 * time scale for slow-motion moments. All effects are restrained and respect
 * the Reduced Motion setting.
 */
class CameraEffectsImpl {
  private trauma = 0;
  private fovKick = 0;
  private slowMoUntil = 0;
  private slowMoScale = 1;
  private hitStopUntil = 0;
  private inHitStop = false;
  private t = 0;
  /** 0..1 lens punch (chromatic aberration) read by the post-processing pass. */
  punchAmount = 0;
  /** Current simulation time scale (1 = real time). */
  timeScale = 1;
  /** Offsets computed by the last update(); read by camera controllers. */
  offsets = { pitch: 0, yaw: 0, roll: 0, fov: 0 };

  impulse(amount: number) {
    if (getSettings().reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  kickFov(degrees: number) {
    if (getSettings().reducedMotion) return;
    this.fovKick = Math.max(this.fovKick, degrees);
  }

  slowMotion(scale: number, seconds: number) {
    const s = getSettings();
    if (!s.slowMotionGoals || s.reducedMotion) return;
    this.slowMoScale = scale;
    this.slowMoUntil = performance.now() + seconds * 1000;
  }

  /** Gameplay slow-motion (abilities): ignores the cosmetic slow-mo setting. scale 1 / 0 s cancels. */
  forceSlow(scale: number, seconds: number) {
    if (seconds <= 0) {
      this.slowMoUntil = 0;
      return;
    }
    this.slowMoScale = scale;
    this.slowMoUntil = Math.max(this.slowMoUntil, performance.now() + seconds * 1000);
    if (this.slowMoScale !== scale) this.slowMoScale = scale;
  }

  /**
   * Impact frame for big hits: a split-second freeze, a lens punch and a
   * shake. strength 0..1. Respects Reduced Motion.
   */
  punch(strength: number) {
    if (getSettings().reducedMotion) return;
    const k = Math.max(0, Math.min(1, strength));
    this.hitStopUntil = Math.max(this.hitStopUntil, performance.now() + 35 + 55 * k);
    this.punchAmount = Math.max(this.punchAmount, 0.4 + 0.6 * k);
    this.trauma = Math.min(1, this.trauma + 0.12 + 0.2 * k);
    this.fovKick = Math.max(this.fovKick, 2 + 4 * k);
  }

  clear() {
    this.punchAmount = 0;
    this.hitStopUntil = 0;
    this.inHitStop = false;
    this.trauma = 0;
    this.fovKick = 0;
    this.slowMoUntil = 0;
    this.timeScale = 1;
  }

  /** Advance with real (unscaled) delta. Returns offsets to apply. */
  update(realDelta: number) {
    this.t += realDelta;
    const now = performance.now();
    const target = (now < this.slowMoUntil ? this.slowMoScale : 1) * getDebug().timeScale;
    if (now < this.hitStopUntil) {
      // Hit-stop: near-freeze, snapping straight back afterwards.
      this.timeScale = 0.05;
      this.inHitStop = true;
    } else if (this.inHitStop) {
      this.inHitStop = false;
      this.timeScale = target;
    } else {
      // Ease in/out of slow motion.
      this.timeScale += (target - this.timeScale) * Math.min(1, realDelta * (target < this.timeScale ? 14 : 4));
    }
    this.punchAmount = Math.max(0, this.punchAmount - realDelta * 4);
    this.trauma = Math.max(0, this.trauma - realDelta * 1.8);
    this.fovKick = Math.max(0, this.fovKick - realDelta * 12);
    const shake = this.trauma * this.trauma;
    const n = (f: number, o: number) => Math.sin(this.t * f + o) * 0.6 + Math.sin(this.t * f * 2.3 + o * 1.7) * 0.4;
    this.offsets.pitch = shake * 0.03 * n(37, 1);
    this.offsets.yaw = shake * 0.03 * n(41, 2);
    this.offsets.roll = shake * 0.02 * n(29, 3);
    this.offsets.fov = this.fovKick;
    return this.offsets;
  }
}

export const CameraEffects = new CameraEffectsImpl();
