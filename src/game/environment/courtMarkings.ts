import * as THREE from "three";
import type { CourtLayout, MarkingPrimitive, Vec2 } from "@/game/sports/types";

/**
 * Converts a sport's 2D marking primitives into a single flat triangle mesh
 * (one draw call per sport layer). Lines are clipped to the court rectangle
 * so scaled arcs never spill past the boundary.
 */
export function buildMarkingGeometry(layout: CourtLayout, lineWidth: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const hw = lineWidth / 2;
  const { halfX, halfZ } = layout.clip;
  const inside = (x: number, z: number) => Math.abs(x) <= halfX + hw + 1e-3 && Math.abs(z) <= halfZ + hw + 1e-3;

  const quad = (a: Vec2, b: Vec2) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) return;
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    if (!inside(mx, mz)) return;
    // Perpendicular, extended slightly along the line to avoid gaps at joints.
    const nx = (-dz / len) * hw;
    const nz = (dx / len) * hw;
    const ex = (dx / len) * hw * 0.5;
    const ez = (dz / len) * hw * 0.5;
    const a0: Vec2 = [a[0] - ex + nx, a[1] - ez + nz];
    const a1: Vec2 = [a[0] - ex - nx, a[1] - ez - nz];
    const b0: Vec2 = [b[0] + ex + nx, b[1] + ez + nz];
    const b1: Vec2 = [b[0] + ex - nx, b[1] + ez - nz];
    // Two triangles, counter-clockwise seen from above (+y).
    pos.push(a0[0], 0, a0[1], b1[0], 0, b1[1], b0[0], 0, b0[1]);
    pos.push(a0[0], 0, a0[1], a1[0], 0, a1[1], b1[0], 0, b1[1]);
  };

  const arcPoints = (c: Vec2, r: number, start: number, end: number): Vec2[] => {
    const steps = Math.max(6, Math.ceil((Math.abs(end - start) * r) / 0.12));
    const pts: Vec2[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = start + ((end - start) * i) / steps;
      pts.push([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r]);
    }
    return pts;
  };

  const emit = (p: MarkingPrimitive) => {
    switch (p.type) {
      case "line":
        quad(p.a, p.b);
        break;
      case "dashedLine": {
        const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
        const dir: Vec2 = [(p.b[0] - p.a[0]) / len, (p.b[1] - p.a[1]) / len];
        for (let s = 0; s < len; s += p.dash + p.gap) {
          const e = Math.min(len, s + p.dash);
          quad([p.a[0] + dir[0] * s, p.a[1] + dir[1] * s], [p.a[0] + dir[0] * e, p.a[1] + dir[1] * e]);
        }
        break;
      }
      case "arc": {
        const pts = arcPoints(p.c, p.r, p.start, p.end);
        for (let i = 0; i < pts.length - 1; i++) quad(pts[i], pts[i + 1]);
        break;
      }
      case "dashedArc": {
        const total = Math.abs(p.end - p.start) * p.r;
        const sign = Math.sign(p.end - p.start);
        for (let s = 0; s < total; s += p.dash + p.gap) {
          const a0 = p.start + (sign * s) / p.r;
          const a1 = p.start + (sign * Math.min(total, s + p.dash)) / p.r;
          const pts = arcPoints(p.c, p.r, a0, a1);
          for (let i = 0; i < pts.length - 1; i++) quad(pts[i], pts[i + 1]);
        }
        break;
      }
      case "dot": {
        const seg = 16;
        for (let i = 0; i < seg; i++) {
          const t0 = (i / seg) * Math.PI * 2;
          const t1 = ((i + 1) / seg) * Math.PI * 2;
          pos.push(
            p.c[0], 0, p.c[1],
            p.c[0] + Math.cos(t1) * p.r, 0, p.c[1] + Math.sin(t1) * p.r,
            p.c[0] + Math.cos(t0) * p.r, 0, p.c[1] + Math.sin(t0) * p.r,
          );
        }
        break;
      }
    }
  };

  layout.markings.forEach(emit);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const normals = new Float32Array(pos.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  g.computeBoundingSphere();
  return g;
}
