import type { CourtLayout, HallDimensions, MarkingPrimitive } from "../types";
import { SCHOOL_GOAL } from "./handballRules";

/**
 * Handball court geometry for a school hall.
 *
 * The official court is 40 × 20 m with a 6 m goal area. School halls are
 * smaller, so the court fills the hall minus a run-off margin and the goal
 * area / free-throw distances scale with the court length (clamped to sane
 * values). All numbers here are derived, never assumed.
 */
export interface HandballCourtGeometry {
  length: number;
  width: number;
  goalAreaRadius: number;
  freeThrowRadius: number;
  penaltyDistance: number;
  keeperLineDistance: number;
  goalWidth: number;
  /** x position of each goal line: [team0 defends -x, team1 defends +x]. */
  goalLineX: [number, number];
}

export const HANDBALL_RUNOFF = 1.0;

export function handballGeometry(hall: HallDimensions, goalWidth = SCHOOL_GOAL.width): HandballCourtGeometry {
  const length = Math.min(40, hall.length - HANDBALL_RUNOFF * 2);
  const width = Math.min(20, hall.width - HANDBALL_RUNOFF * 2);
  const scale = length / 40;
  const goalAreaRadius = clamp(6 * scale + 0.9, 4.0, 6);
  const freeThrowRadius = goalAreaRadius + 3;
  return {
    length,
    width,
    goalAreaRadius,
    freeThrowRadius,
    penaltyDistance: goalAreaRadius + 1.5,
    keeperLineDistance: Math.max(2.5, goalAreaRadius - 1.5),
    goalWidth,
    goalLineX: [-length / 2, length / 2],
  };
}

export function handballCourt(hall: HallDimensions): CourtLayout {
  const g = handballGeometry(hall);
  const hx = g.length / 2;
  const hz = g.width / 2;
  const gw = g.goalWidth / 2;
  const m: MarkingPrimitive[] = [
    // Boundary
    { type: "line", a: [-hx, -hz], b: [hx, -hz] },
    { type: "line", a: [-hx, hz], b: [hx, hz] },
    { type: "line", a: [-hx, -hz], b: [-hx, hz] },
    { type: "line", a: [hx, -hz], b: [hx, hz] },
    // Centre line + throw-off point
    { type: "line", a: [0, -hz], b: [0, hz] },
    { type: "dot", c: [0, 0], r: 0.1 },
  ];

  for (const side of [-1, 1] as const) {
    const gx = side * hx;
    const inward = -side; // direction towards the court centre
    const r = g.goalAreaRadius;
    const fr = g.freeThrowRadius;
    // Goal area: two quarter circles around the posts joined by a straight line.
    if (side === -1) {
      m.push({ type: "arc", c: [gx, gw], r, start: 0, end: Math.PI / 2 });
      m.push({ type: "arc", c: [gx, -gw], r, start: -Math.PI / 2, end: 0 });
      m.push({ type: "dashedArc", c: [gx, gw], r: fr, start: 0, end: Math.PI / 2, dash: 0.15, gap: 0.15 });
      m.push({ type: "dashedArc", c: [gx, -gw], r: fr, start: -Math.PI / 2, end: 0, dash: 0.15, gap: 0.15 });
    } else {
      m.push({ type: "arc", c: [gx, gw], r, start: Math.PI / 2, end: Math.PI });
      m.push({ type: "arc", c: [gx, -gw], r, start: Math.PI, end: (3 * Math.PI) / 2 });
      m.push({ type: "dashedArc", c: [gx, gw], r: fr, start: Math.PI / 2, end: Math.PI, dash: 0.15, gap: 0.15 });
      m.push({ type: "dashedArc", c: [gx, -gw], r: fr, start: Math.PI, end: (3 * Math.PI) / 2, dash: 0.15, gap: 0.15 });
    }
    m.push({ type: "line", a: [gx + inward * r, -gw], b: [gx + inward * r, gw] });
    m.push({ type: "dashedLine", a: [gx + inward * fr, -gw], b: [gx + inward * fr, gw], dash: 0.15, gap: 0.15 });
    // Penalty (7 m) line
    const px = gx + inward * g.penaltyDistance;
    m.push({ type: "line", a: [px, -0.5], b: [px, 0.5] });
    // Goalkeeper restraining line
    const kx = gx + inward * g.keeperLineDistance;
    m.push({ type: "line", a: [kx, -0.075], b: [kx, 0.075] });
  }

  return { length: g.length, width: g.width, clip: { halfX: hx, halfZ: hz }, markings: m };
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}
