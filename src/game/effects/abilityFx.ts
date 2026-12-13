import { getMatch } from "@/stores/matchStore";

/** How an ability looks on screen while it runs. */
export type AbilityFxStyle = "speed" | "air" | "time" | "power" | "field";

const STYLES: Record<string, AbilityFxStyle> = {
  turbo: "speed",
  blink: "speed",
  bulldozer: "speed",
  skyspike: "air",
  skyhook: "air",
  focus: "time",
  magnet: "field",
  playmaker: "field",
  perfectset: "field",
};

export const abilityFxStyle = (id: string): AbilityFxStyle => STYLES[id] ?? "power";

export interface FxBurst {
  id: number;
  x: number;
  y: number;
  z: number;
  color: string;
  /** Rough radius scale (1 = activation). */
  size: number;
  /** Light pillar as well as the floor shockwave. */
  pillar: boolean;
  born: number;
}

/**
 * Tiny event bus for ability visuals. The sims call it; the HUD overlay and
 * the in-world burst renderer read it. Purely cosmetic.
 */
export interface FxConfetti {
  x: number;
  y: number;
  z: number;
  colors: string[];
  count: number;
  /** Mostly-horizontal spray direction (unit-ish, x/z) or null for a fountain. */
  dir: { x: number; z: number } | null;
}

class AbilityFxBus {
  bursts: FxBurst[] = [];
  confettiQueue: FxConfetti[] = [];
  private seq = 0;

  /** Celebration confetti (goals / points). Purely cosmetic. */
  confetti(pos: { x: number; y: number; z: number }, colors: string[], count = 120, dir: { x: number; z: number } | null = null) {
    this.confettiQueue.push({ x: pos.x, y: pos.y, z: pos.z, colors, count, dir });
  }

  /** Shockwave ring on the floor (and optionally a light pillar) at a world point. */
  burst(pos: { x: number; y: number; z: number }, color: string, size = 1, pillar = false) {
    this.bursts.push({ id: ++this.seq, x: pos.x, y: pos.y, z: pos.z, color, size, pillar, born: performance.now() / 1000 });
    if (this.bursts.length > 12) this.bursts.shift();
  }

  /** The player activated an ability: full-screen splash + flash. */
  splash(id: string, name: string, tagline: string, color: string) {
    const m = getMatch();
    m.patch({ abilityFx: { seq: (m.abilityFx?.seq ?? 0) + 1, name, tagline, color, style: abilityFxStyle(id) } });
  }

  reset() {
    this.bursts = [];
    this.confettiQueue = [];
  }
}

export const AbilityFx = new AbilityFxBus();
