import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MatchResult } from "./matchStore";

/** XP needed to go from `level` to `level + 1` (gentle ramp). */
export const xpToNext = (level: number) => 100 + (level - 1) * 40;

export function levelFromXp(xp: number) {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= xpToNext(level)) {
    rest -= xpToNext(level);
    level++;
  }
  return { level, into: rest, need: xpToNext(level) };
}

/** XP for one finished match or challenge: showing up always pays a little. */
export function xpForResult(r: MatchResult): { total: number; parts: Array<[string, number]> } {
  const parts: Array<[string, number]> = [["Played", 40]];
  parts.push(["Rating", Math.round(r.rating * 8)]);
  const versus = r.modeId !== "training" && r.modeId !== "shootout" && r.modeId !== "free-play" && r.modeId !== "spike-practice";
  if (versus) {
    const me = r.score[r.humanTeam];
    const them = r.score[r.humanTeam === 0 ? 1 : 0];
    if (me > them) parts.push(["Win", 60]);
    else if (me === them) parts.push(["Draw", 25]);
  }
  if (r.stats.goals > 0) parts.push(["Goals", r.stats.goals * 10]);
  if (r.mvp?.isHuman) parts.push(["Player of the match", 30]);
  return { total: parts.reduce((a, [, v]) => a + v, 0), parts };
}

interface ProgressState {
  xp: number;
  matches: number;
  award: (xp: number) => void;
}

export const useProgress = create<ProgressState>()(
  persist(
    (set) => ({
      xp: 0,
      matches: 0,
      award: (xp) => set((s) => ({ xp: s.xp + Math.max(0, Math.round(xp)), matches: s.matches + 1 })),
    }),
    { name: "modulo-sport.progress.v1", version: 1 },
  ),
);
