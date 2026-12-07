import type { CourtLayout, HallDimensions, SportDefinition } from "../types";

/**
 * Volleyball (6v6) — architecture placeholder, not playable yet.
 *
 * The definition already provides the real court markings (they are painted
 * on the greybox floor) and the ball spec, so the future game module only has
 * to add its own game component, rules engine (rally scoring, rotations,
 * touches per side) and AI. Nothing in the shared systems assumes goals.
 */
export interface VolleyballRules {
  pointsToWinSet: number;
  setsToWin: number;
  winBy: number;
  maxTouches: number;
  rotation: boolean;
  netHeight: number;
}

export function volleyballCourt(_hall: HallDimensions): CourtLayout {
  const hx = 9;
  const hz = 4.5;
  const attack = 3;
  return {
    length: 18,
    width: 9,
    clip: { halfX: hx, halfZ: hz },
    markings: [
      { type: "line", a: [-hx, -hz], b: [hx, -hz] },
      { type: "line", a: [-hx, hz], b: [hx, hz] },
      { type: "line", a: [-hx, -hz], b: [-hx, hz] },
      { type: "line", a: [hx, -hz], b: [hx, hz] },
      { type: "line", a: [0, -hz], b: [0, hz] },
      { type: "line", a: [-attack, -hz], b: [-attack, hz] },
      { type: "line", a: [attack, -hz], b: [attack, hz] },
    ],
  };
}

export const volleyballSport: SportDefinition<VolleyballRules> = {
  id: "volleyball",
  name: "Volleyball",
  short: "VB",
  tagline: "6 v 6. Bump, set, spike.",
  description: "Rally scoring, rotations, serving, setting, spiking and blocking at the net.",
  status: "coming-soon",
  players: { min: 2, max: 6, default: 6, official: 6 },
  roles: ["setter", "outside", "middle", "opposite", "libero"],
  ball: {
    radius: 0.105,
    mass: 0.27,
    restitution: 0.78,
    friction: 0.6,
    linearDamping: 0.22,
    angularDamping: 0.3,
    magnus: 0.0018,
    colors: ["#f6f3e6", "#2f62c9"],
  },
  court: volleyballCourt,
  modes: [
    {
      id: "match",
      name: "6v6 Match",
      tagline: "Coming soon",
      description: "Best-of-three sets with rotations.",
      status: "coming-soon",
      options: { teamSize: true, duration: false, difficulty: true, rulesPreset: true },
    },
  ],
  defaultRules: { pointsToWinSet: 25, setsToWin: 2, winBy: 2, maxTouches: 3, rotation: true, netHeight: 2.24 },
  controls: [],
};
