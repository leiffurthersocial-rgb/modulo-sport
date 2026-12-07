import type { GymConfig, Vec3Tuple, WallSide } from "./gymTypes";

/**
 * Helpers to place things relative to a wall.
 *
 *  offset: position along the wall (north/south → world x, east/west → world z)
 *  y:      height above the floor
 *  d:      distance from the inner wall face into the room (negative = into the wall)
 */
export interface WallFrame {
  side: WallSide;
  /** Inner length of the wall. */
  length: number;
  /** Rotation that makes an object's local +z face into the room and local +x run along the wall. */
  rotationY: number;
  at(offset: number, y: number, d: number): Vec3Tuple;
}

export function wallFrame(gym: GymConfig, side: WallSide): WallFrame {
  const { length: L, width: W } = gym.dimensions;
  switch (side) {
    case "north":
      return { side, length: L, rotationY: 0, at: (o, y, d) => [o, y, -W / 2 + d] };
    case "south":
      return { side, length: L, rotationY: Math.PI, at: (o, y, d) => [o, y, W / 2 - d] };
    case "west":
      return { side, length: W, rotationY: Math.PI / 2, at: (o, y, d) => [-L / 2 + d, y, o] };
    case "east":
      return { side, length: W, rotationY: -Math.PI / 2, at: (o, y, d) => [L / 2 - d, y, o] };
  }
}

/**
 * For walls where local +x runs opposite to the world axis used for offsets
 * (south: local +x = world -x; west: local +x = world -z), a local x
 * coordinate must be negated to match `offset`.
 */
export function offsetSign(side: WallSide): number {
  return side === "south" || side === "west" ? -1 : 1;
}

export interface Opening {
  center: number;
  width: number;
  bottom: number;
  top: number;
}

export interface WallRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * Splits a wall (from -length/2 … length/2, height 0 … height) into solid
 * rectangles around rectangular openings (windows, doors).
 */
export function wallSegments(length: number, height: number, openings: Opening[]): WallRect[] {
  const half = length / 2;
  const xs = new Set<number>([-half, half]);
  for (const o of openings) {
    xs.add(Math.max(-half, o.center - o.width / 2));
    xs.add(Math.min(half, o.center + o.width / 2));
  }
  const sorted = [...xs].sort((a, b) => a - b);
  const columns: Array<{ x0: number; x1: number; spans: Array<[number, number]> }> = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const x0 = sorted[i];
    const x1 = sorted[i + 1];
    if (x1 - x0 < 1e-4) continue;
    const mid = (x0 + x1) / 2;
    const holes = openings
      .filter((o) => Math.abs(mid - o.center) < o.width / 2)
      .map((o) => [o.bottom, o.top] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    const spans: Array<[number, number]> = [];
    let y = 0;
    for (const [b, t] of holes) {
      if (b > y + 1e-4) spans.push([y, b]);
      y = Math.max(y, t);
    }
    if (y < height - 1e-4) spans.push([y, height]);
    columns.push({ x0, x1, spans });
  }
  // Merge neighbouring columns with identical spans.
  const merged: typeof columns = [];
  for (const c of columns) {
    const prev = merged[merged.length - 1];
    if (prev && JSON.stringify(prev.spans) === JSON.stringify(c.spans) && Math.abs(prev.x1 - c.x0) < 1e-4) {
      prev.x1 = c.x1;
    } else merged.push({ ...c, spans: [...c.spans] });
  }
  const rects: WallRect[] = [];
  for (const c of merged) for (const [y0, y1] of c.spans) rects.push({ x0: c.x0, x1: c.x1, y0, y1 });
  return rects;
}
