import type { CourtLayout, HallDimensions, SportDefinition } from "../types";

/**
 * Boxing: a 1v1 match (punches only) in a ring in the middle of the hall.
 * Best of three rounds; a round ends on a knockout or when the clock runs out
 * (more health left wins it).
 */
export interface BoxingRules {
  rounds: number;
  roundSeconds: number;
  /** Ring half size (m). */
  ringHalf: number;
}

export const FIGHT_RULES: BoxingRules = { rounds: 3, roundSeconds: 60, ringHalf: 3.5 };

export function boxingRing(_hall: HallDimensions): CourtLayout {
  const h = FIGHT_RULES.ringHalf;
  return {
    length: h * 2,
    width: h * 2,
    clip: { halfX: h, halfZ: h },
    markings: [
      { type: "line", a: [-h, -h], b: [h, -h] },
      { type: "line", a: [-h, h], b: [h, h] },
      { type: "line", a: [-h, -h], b: [-h, h] },
      { type: "line", a: [h, -h], b: [h, h] },
    ],
  };
}

export const boxingSport: SportDefinition<BoxingRules> = {
  id: "boxing",
  name: "Boxing",
  short: "BX",
  tagline: "Jab, hook, slip.",
  description: "1v1 boxing in the ring against a classmate: jabs, crosses and hooks, blocking and slipping.",
  status: "playable",
  players: { min: 1, max: 1, default: 1, official: 1 },
  roles: ["boxer"],
  // No ball; the spec is required by the sport contract and unused here.
  ball: { radius: 0.1, mass: 0.1, restitution: 0, friction: 1, linearDamping: 1, angularDamping: 1, magnus: 0, colors: ["#ffffff", "#ffffff"] },
  court: boxingRing,
  modes: [
    {
      id: "match",
      name: "Match",
      tagline: "Best of three rounds.",
      description: "Three 60-second rounds against a random classmate. Knock them out or have more health left when the bell rings.",
      status: "playable",
      options: { teamSize: false, duration: false, difficulty: true },
      setupNote:
        "Tap Punch for a jab, tap again quickly for a cross. Hook is slower but hits hardest (and harder still right after a jab–cross). Hold Block to guard against punches from the front, tap Sprint while moving to slip one, and hit them while they wind up for a counter.",
    },
  ],
  defaultRules: FIGHT_RULES,
  controls: [
    { action: "Move / look", keyboard: "W A S D + mouse", touch: "Stick + swipe" },
    { action: "Punch (repeat: jab → cross)", keyboard: "Left mouse / F", touch: "Punch" },
    { action: "Hook (power punch)", keyboard: "Right mouse / Q", touch: "Hook" },
    { action: "Block (hold)", keyboard: "Space", touch: "Block" },
    { action: "Slip (tap while moving)", keyboard: "Shift", touch: "Sprint" },
  ],
};
