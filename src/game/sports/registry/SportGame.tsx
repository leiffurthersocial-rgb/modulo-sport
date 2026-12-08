"use client";

import { lazy, Suspense, type ComponentType } from "react";
import { useApp } from "@/stores/appStore";
import type { SportId } from "../types";

/**
 * Maps sport ids to their (lazily loaded) in-game component. A sport that is
 * not yet playable simply has no entry here.
 */
const GAME_COMPONENTS: Partial<Record<SportId, ComponentType>> = {
  handball: lazy(() => import("../handball/HandballGame").then((m) => ({ default: m.HandballGame }))),
  volleyball: lazy(() => import("../volleyball/VolleyballGame").then((m) => ({ default: m.VolleyballGame }))),
  boxing: lazy(() => import("../boxing/FightGame").then((m) => ({ default: m.FightGame }))),
};

export function SportGame() {
  const sportId = useApp((s) => s.setup.sportId);
  const Game = GAME_COMPONENTS[sportId];
  if (!Game) return null;
  return (
    <Suspense fallback={null}>
      <Game />
    </Suspense>
  );
}
