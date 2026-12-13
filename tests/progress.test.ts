import { describe, expect, it } from "vitest";
import { levelFromXp, xpForResult, xpToNext } from "@/stores/progressStore";
import type { MatchResult } from "@/stores/matchStore";

describe("progression", () => {
  it("levels up on the curve", () => {
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(xpToNext(1)).level).toBe(2);
    expect(levelFromXp(xpToNext(1) + xpToNext(2) - 1)).toMatchObject({ level: 2, into: xpToNext(2) - 1 });
  });
  it("pays more for a win than a loss", () => {
    const base = { modeId: "quick", humanTeam: 0, rating: 7, stats: { goals: 2 } } as unknown as MatchResult;
    const win = xpForResult({ ...base, score: [5, 3] } as MatchResult).total;
    const loss = xpForResult({ ...base, score: [3, 5] } as MatchResult).total;
    expect(win - loss).toBe(60);
    expect(loss).toBeGreaterThan(0);
  });
});
