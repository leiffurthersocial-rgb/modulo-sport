import { describe, expect, it } from "vitest";
import { effectiveProfile, QUALITY_PRESETS } from "@/game/core/quality";
import { passiveMods } from "@/game/characters/passives";
import { CharacterRegistry } from "@/game/characters/CharacterRegistry";
import { HANDBALL_ABILITIES } from "@/game/sports/handball/handballAbilities";
import { VOLLEYBALL_ABILITIES } from "@/game/sports/volleyball/volleyballAbilities";

describe("quality presets", () => {
  it("scale post-processing with quality and drop it on battery saver", () => {
    expect(QUALITY_PRESETS.low.post).toBe(0);
    expect(QUALITY_PRESETS.medium.post).toBe(1);
    expect(QUALITY_PRESETS.high.post).toBe(2);
    for (const q of ["low", "medium", "high"] as const) {
      const p = effectiveProfile(q, true);
      expect(p.post).toBe(0);
      expect(p.environmentMap).toBe(false);
      expect(p.dpr[1]).toBeLessThanOrEqual(1);
    }
  });
});

describe("roster", () => {
  const all = CharacterRegistry.all();

  it("has every classmate with stats in range", () => {
    expect(all.length).toBeGreaterThanOrEqual(8);
    for (const c of all) {
      for (const v of Object.values(c.attributes)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
    }
  });

  it("balances every classmate to the same stat budget", () => {
    for (const c of all) expect(Object.values(c.attributes).reduce((a, b) => a + b, 0), c.id).toBe(300);
  });

  it("keeps Leif the fastest (his gimmick)", () => {
    const leif = all.find((c) => c.id === "leif")!;
    for (const c of all) if (c.id !== "leif") expect(leif.attributes.speed).toBeGreaterThan(c.attributes.speed);
  });

  it("gives everyone a distinct passive with modest multipliers", () => {
    const seen = new Set<string>();
    for (const c of all) {
      const m = passiveMods(c) as unknown as Record<string, number | string>;
      for (const [k, v] of Object.entries(m)) {
        if (typeof v !== "number" || k === "timing") continue; // timing is an additive window bonus
        expect(v, `${c.id}.${k}`).toBeGreaterThan(0.5);
        expect(v, `${c.id}.${k}`).toBeLessThan(1.6);
      }
      seen.add(JSON.stringify(m));
    }
    expect(seen.size).toBe(all.length);
  });

  it("assigns real abilities in both sports", () => {
    for (const c of all) {
      expect(HANDBALL_ABILITIES[c.abilities!.handball as keyof typeof HANDBALL_ABILITIES], c.id).toBeTruthy();
      expect(VOLLEYBALL_ABILITIES[c.abilities!.volleyball as keyof typeof VOLLEYBALL_ABILITIES], c.id).toBeTruthy();
    }
  });
});
