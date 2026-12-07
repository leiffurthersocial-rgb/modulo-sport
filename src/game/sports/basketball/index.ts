import type { CourtLayout, HallDimensions, MarkingPrimitive, SportDefinition } from "../types";

/** Basketball — architecture placeholder (markings + ball spec ready). */
export interface BasketballRules {
  quarterLength: number;
  shotClock: number;
  threePointLine: boolean;
}

export function basketballCourt(hall: HallDimensions): CourtLayout {
  const length = Math.min(28, hall.length - 2);
  const width = Math.min(15, hall.width - 2);
  const hx = length / 2;
  const hz = width / 2;
  const hoopInset = 1.575;
  const keyLen = 5.8;
  const keyHalf = 2.45;
  const three = Math.min(6.75, hz - 0.3);
  const m: MarkingPrimitive[] = [
    { type: "line", a: [-hx, -hz], b: [hx, -hz] },
    { type: "line", a: [-hx, hz], b: [hx, hz] },
    { type: "line", a: [-hx, -hz], b: [-hx, hz] },
    { type: "line", a: [hx, -hz], b: [hx, hz] },
    { type: "line", a: [0, -hz], b: [0, hz] },
    { type: "arc", c: [0, 0], r: 1.8, start: 0, end: Math.PI * 2 },
  ];
  for (const s of [-1, 1] as const) {
    const ex = s * hx;
    const kx = ex - s * keyLen;
    m.push({ type: "line", a: [ex, -keyHalf], b: [kx, -keyHalf] });
    m.push({ type: "line", a: [ex, keyHalf], b: [kx, keyHalf] });
    m.push({ type: "line", a: [kx, -keyHalf], b: [kx, keyHalf] });
    const mid = s === -1 ? 0 : Math.PI;
    m.push({ type: "arc", c: [kx, 0], r: 1.8, start: mid - Math.PI / 2, end: mid + Math.PI / 2 });
    const hoopX = ex - s * hoopInset;
    m.push({ type: "arc", c: [hoopX, 0], r: three, start: mid - Math.PI / 2, end: mid + Math.PI / 2 });
  }
  return { length, width, clip: { halfX: hx, halfZ: hz }, markings: m };
}

export const basketballSport: SportDefinition<BasketballRules> = {
  id: "basketball",
  name: "Basketball",
  short: "BB",
  tagline: "Dribble, drive, drain it.",
  description: "Half-court and full-court games using the wall-mounted hoops.",
  status: "coming-soon",
  players: { min: 1, max: 5, default: 3, official: 5 },
  roles: ["guard", "forward", "center"],
  ball: {
    radius: 0.12,
    mass: 0.62,
    restitution: 0.8,
    friction: 0.9,
    linearDamping: 0.05,
    angularDamping: 0.2,
    magnus: 0.0006,
    colors: ["#d9632b", "#1d1d1d"],
  },
  court: basketballCourt,
  modes: [
    {
      id: "match",
      name: "3v3 Match",
      tagline: "Coming soon",
      description: "Half-court three-on-three.",
      status: "coming-soon",
      options: { teamSize: true, duration: true, difficulty: true, rulesPreset: false },
    },
  ],
  defaultRules: { quarterLength: 300, shotClock: 24, threePointLine: true },
  controls: [],
};
