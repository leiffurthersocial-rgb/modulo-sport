/** Teams are named after their captain: the human, and the first opponent. */
export function captainTeamNames(
  athletes: ReadonlyArray<{ name: string; team: number; isHuman: boolean; role?: string }>,
  fallback: [string, string],
): [string, string] {
  const captain = (t: number) =>
    athletes.find((a) => a.team === t && a.isHuman) ?? athletes.find((a) => a.team === t && a.role !== "keeper") ?? athletes.find((a) => a.team === t);
  return [0, 1].map((t) => {
    const c = captain(t);
    return c ? `Team ${c.name}` : fallback[t];
  }) as [string, string];
}

/** Player names per team for the pre-match line-up card. */
export function lineups(athletes: ReadonlyArray<{ name: string; team: number; isHuman: boolean; role?: string }>): [string[], string[]] {
  return [0, 1].map((t) =>
    athletes
      .filter((a) => a.team === t)
      .sort((a, b) => Number(b.isHuman) - Number(a.isHuman) || Number(a.role === "keeper") - Number(b.role === "keeper"))
      .map((a) => (a.role === "keeper" ? `${a.name} (GK)` : a.name)),
  ) as [string[], string[]];
}
