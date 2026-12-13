import * as THREE from "three";
import { GeometryBatch, local, type ColliderBox } from "./geometryBatch";
import type { DoorSpec, GymConfig, MaterialId, PropSpec, Vec3Tuple, WallSide } from "./gymTypes";
import { wallFrame, wallSegments, type Opening } from "./wallLayout";

/**
 * Pure function: GymConfig → merged geometry per material + colliders +
 * dynamic "features" (things that need their own component: scoreboard
 * screens, clocks, light positions for the environment map).
 */
export interface GymFeature {
  position: Vec3Tuple;
  rotationY: number;
}

export interface GymBuild {
  geometries: Map<MaterialId, THREE.BufferGeometry>;
  colliders: ColliderBox[];
  lights: Vec3Tuple[];
  scoreboards: GymFeature[];
  clocks: GymFeature[];
}

const SIDES: WallSide[] = ["north", "south", "east", "west"];

export function buildGym(gym: GymConfig, detail: 0 | 1 | 2): GymBuild {
  const tiles: Partial<Record<MaterialId, number>> = {};
  for (const [id, spec] of Object.entries(gym.materials) as Array<[MaterialId, GymConfig["materials"][MaterialId]]>) {
    if (spec.textures?.tileSize) tiles[id] = spec.textures.tileSize;
  }
  const b = new GeometryBatch(tiles);
  const lights: Vec3Tuple[] = [];
  const scoreboards: GymFeature[] = [];
  const clocks: GymFeature[] = [];

  buildShell(b, gym);
  buildCeiling(b, gym, lights);
  buildWindows(b, gym);
  for (const d of gym.doors) buildDoor(b, gym, d);
  if (gym.padding.enabled) buildPadding(b, gym);
  buildBenches(b, gym);
  buildWallBars(b, gym, detail);
  buildHoops(b, gym);
  for (const p of gym.props) buildProp(b, gym, p, detail, scoreboards, clocks);

  return { geometries: b.build(), colliders: b.colliders, lights, scoreboards, clocks };
}

// ---------------------------------------------------------------------------- shell
function openingsFor(gym: GymConfig, side: WallSide): Opening[] {
  const o: Opening[] = [];
  for (const w of gym.windows)
    if (w.wall === side) o.push({ center: w.offset, width: w.width, bottom: w.sillHeight, top: w.sillHeight + w.height });
  for (const d of gym.doors) if (d.wall === side) o.push({ center: d.offset, width: d.width, bottom: 0, top: d.height });
  return o;
}

function buildShell(b: GeometryBatch, gym: GymConfig) {
  const { length: L, width: W, height: H, wallThickness: t } = gym.dimensions;
  const floorTile = gym.materials.floor.textures?.tileSize ?? 2;

  // Floor slab (visual + collider)
  b.box("floor", [L + 2 * t, 0.2, W + 2 * t], [0, -0.1, 0], 0, floorTile);
  b.collider([L / 2 + 2, 0.5, W / 2 + 2], [0, -0.5, 0]);
  // Ceiling slab
  b.box("ceiling", [L + 2 * t, 0.2, W + 2 * t], [0, H + 0.1, 0], 0, 2);
  b.collider([L / 2 + 2, 0.5, W / 2 + 2], [0, H + 0.5, 0]);

  for (const side of SIDES) {
    const f = wallFrame(gym, side);
    const ext = side === "north" || side === "south" ? 2 * t : 0;
    const len = f.length + ext;
    const rects = wallSegments(len, H, openingsFor(gym, side));
    const band = gym.walls.lowerBandHeight;
    for (const r of rects) {
      // Split each solid rect at the lower band height (two materials).
      const parts: Array<[number, number, MaterialId]> = [];
      if (r.y0 < band && r.y1 > band) {
        parts.push([r.y0, band, "wallLower"], [band, r.y1, "wall"]);
      } else parts.push([r.y0, r.y1, r.y1 <= band ? "wallLower" : "wall"]);
      for (const [y0, y1, mat] of parts) {
        const w = r.x1 - r.x0;
        b.box(mat, [w, y1 - y0, t], f.at((r.x0 + r.x1) / 2, (y0 + y1) / 2, -t / 2), f.rotationY);
      }
    }
    // Thick collider behind the inner face so fast balls never tunnel.
    b.collider([len / 2 + 1, H / 2 + 1, 0.5], f.at(0, H / 2, -0.5), f.rotationY);

    // Skirting board (interrupted at doors)
    const doorOpenings = gym.doors
      .filter((d) => d.wall === side)
      .map((d) => ({ center: d.offset, width: d.width + 0.16, bottom: 0, top: 1 }));
    const sk = gym.walls.skirtingHeight;
    for (const r of wallSegments(f.length, sk, doorOpenings)) {
      b.box("skirting", [r.x1 - r.x0, sk, 0.02], f.at((r.x0 + r.x1) / 2, sk / 2, 0.01), f.rotationY);
    }
    // Thin divider line between the wall bands
    b.box("skirting", [f.length, 0.04, 0.012], f.at(0, gym.walls.lowerBandHeight, 0.006), f.rotationY);
  }
}

// ---------------------------------------------------------------------------- ceiling
function buildCeiling(b: GeometryBatch, gym: GymConfig, lights: Vec3Tuple[]) {
  const { length: L, width: W, height: H } = gym.dimensions;
  const c = gym.ceiling;
  const flange = 0.03;
  for (let i = 0; i < c.beamCount; i++) {
    const x = -L / 2 + ((i + 0.5) * L) / c.beamCount;
    b.box("beam", [0.05, c.beamDepth, W], [x, H - c.beamDepth / 2, 0]);
    b.box("beam", [c.beamWidth, flange, W], [x, H - c.beamDepth + flange / 2, 0]);
    b.box("beam", [c.beamWidth, flange, W], [x, H - flange / 2, 0]);
  }
  // Purlins running along the hall
  for (const z of [-W / 3, 0, W / 3]) b.box("beam", [L, 0.12, 0.12], [0, H - 0.06, z]);

  const { rows, cols, size, inset } = c.lights;
  const y = H - c.beamDepth - 0.25;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = cols === 1 ? 0 : -L / 2 + inset[0] + (k * (L - 2 * inset[0])) / (cols - 1);
      const z = rows === 1 ? 0 : -W / 2 + inset[1] + (r * (W - 2 * inset[1])) / (rows - 1);
      // Housing and hangers use the ceiling "beam" metal, which casts no shadow:
      // a lamp must not throw its own shadow onto the floor below it.
      b.box("beam", [size[0] + 0.08, 0.09, size[1] + 0.08], [x, y + 0.05, z]);
      b.box("lightFixture", [size[0], 0.02, size[1]], [x, y, z]);
      for (const sx of [-1, 1]) b.cylinder("beam", 0.006, H - y, [x + (sx * size[0]) / 2.4, (H + y) / 2, z], [0, 0, 0], 4);
      lights.push([x, y, z]);
    }
  }
}

// ---------------------------------------------------------------------------- windows & doors
function buildWindows(b: GeometryBatch, gym: GymConfig) {
  const t = gym.dimensions.wallThickness;
  for (const w of gym.windows) {
    const f = wallFrame(gym, w.wall);
    const y0 = w.sillHeight;
    const y1 = w.sillHeight + w.height;
    const cy = (y0 + y1) / 2;
    const fw = 0.07;
    const depth = -t * 0.35;
    // Glass (emissive frosted pane, fills the opening)
    b.box("glass", [w.width, w.height, 0.02], f.at(w.offset, cy, -t * 0.55), f.rotationY);
    // Frame
    b.box("windowFrame", [w.width, fw, 0.1], f.at(w.offset, y1 - fw / 2, depth), f.rotationY);
    b.box("windowFrame", [w.width, fw, 0.1], f.at(w.offset, y0 + fw / 2, depth), f.rotationY);
    b.box("windowFrame", [fw, w.height, 0.1], f.at(w.offset - w.width / 2 + fw / 2, cy, depth), f.rotationY);
    b.box("windowFrame", [fw, w.height, 0.1], f.at(w.offset + w.width / 2 - fw / 2, cy, depth), f.rotationY);
    const div = w.divisions ?? 1;
    for (let i = 1; i < div; i++) {
      const x = w.offset - w.width / 2 + (i * w.width) / div;
      b.box("windowFrame", [0.05, w.height, 0.08], f.at(x, cy, depth), f.rotationY);
    }
    // Sill
    b.box("windowFrame", [w.width + 0.1, 0.04, t * 0.5 + 0.08], f.at(w.offset, y0 - 0.02, -t * 0.25 + 0.04), f.rotationY);
  }
}

function buildDoor(b: GeometryBatch, gym: GymConfig, d: DoorSpec) {
  const f = wallFrame(gym, d.wall);
  const jamb = 0.07;
  const h = d.height;
  // Frame (protrudes slightly into the room)
  b.box("doorFrame", [jamb, h + jamb, 0.06], f.at(d.offset - d.width / 2 - jamb / 2, (h + jamb) / 2, 0.01), f.rotationY);
  b.box("doorFrame", [jamb, h + jamb, 0.06], f.at(d.offset + d.width / 2 + jamb / 2, (h + jamb) / 2, 0.01), f.rotationY);
  b.box("doorFrame", [d.width + 2 * jamb, jamb, 0.06], f.at(d.offset, h + jamb / 2, 0.01), f.rotationY);
  const leafDepth = -0.06;
  if (d.kind === "storage") {
    b.box("door", [d.width, h, 0.05], f.at(d.offset, h / 2, leafDepth), f.rotationY);
    for (let y = 0.3; y < h - 0.1; y += 0.3) {
      b.box("doorFrame", [d.width - 0.02, 0.015, 0.012], f.at(d.offset, y, leafDepth + 0.03), f.rotationY);
    }
    b.box("steel", [0.3, 0.04, 0.05], f.at(d.offset, 0.9, leafDepth + 0.05), f.rotationY);
  } else {
    const leaves = d.kind === "double" ? 2 : 1;
    const lw = d.width / leaves;
    for (let i = 0; i < leaves; i++) {
      const cx = d.offset - d.width / 2 + lw * (i + 0.5);
      b.box("door", [lw - 0.012, h - 0.01, 0.05], f.at(cx, h / 2, leafDepth), f.rotationY);
      // Vision panel
      b.box("glass", [lw * 0.35, 0.7, 0.052], f.at(cx, h * 0.68, leafDepth), f.rotationY);
      // Handle / push bar
      const hx = leaves === 2 ? (i === 0 ? cx + lw * 0.38 : cx - lw * 0.38) : cx + lw * 0.38;
      if (d.kind === "double") b.box("steel", [lw * 0.8, 0.05, 0.06], f.at(cx, 1.0, leafDepth + 0.06), f.rotationY);
      else b.box("steel", [0.14, 0.025, 0.06], f.at(hx, 1.0, leafDepth + 0.06), f.rotationY);
    }
  }
  if (d.exitSign) b.box("exitSign", [0.42, 0.16, 0.05], f.at(d.offset, h + 0.3, 0.03), f.rotationY);
}

// ---------------------------------------------------------------------------- padding
function buildPadding(b: GeometryBatch, gym: GymConfig) {
  const p = gym.padding;
  for (const side of p.walls) {
    const f = wallFrame(gym, side);
    const doors = gym.doors.filter((d) => d.wall === side);
    const n = Math.floor(f.length / p.panelWidth);
    const start = -(n * p.panelWidth) / 2;
    for (let i = 0; i < n; i++) {
      const c = start + (i + 0.5) * p.panelWidth;
      const blocked = doors.some((d) => Math.abs(c - d.offset) < d.width / 2 + p.panelWidth / 2 + 0.05);
      if (blocked) continue;
      b.box("padding", [p.panelWidth - p.gap, p.height - 0.12, p.thickness], f.at(c, 0.12 + (p.height - 0.12) / 2, p.thickness / 2), f.rotationY);
    }
    b.collider([f.length / 2, p.height / 2, p.thickness / 2], f.at(0, p.height / 2, p.thickness / 2), f.rotationY);
  }
}

// ---------------------------------------------------------------------------- equipment
function buildBenches(b: GeometryBatch, gym: GymConfig) {
  for (const bench of gym.benches) {
    const base = bench.position;
    const r = bench.rotation;
    const L = bench.length;
    b.box("bench", [L, 0.04, 0.24], local(base, r, 0, 0.3, 0), r);
    b.box("bench", [L - 0.4, 0.06, 0.1], local(base, r, 0, 0.08, 0), r);
    for (const s of [-1, 1]) {
      const x = s * (L / 2 - 0.25);
      b.box("benchLegs", [0.05, 0.28, 0.36], local(base, r, x, 0.14, 0), r);
      b.box("benchLegs", [0.05, 0.03, 0.42], local(base, r, x, 0.015, 0), r);
    }
    b.collider([L / 2, 0.16, 0.18], local(base, r, 0, 0.16, 0), r);
  }
}

function buildWallBars(b: GeometryBatch, gym: GymConfig, detail: 0 | 1 | 2) {
  for (const wb of gym.wallBars) {
    const f = wallFrame(gym, wb.wall);
    const total = wb.units * wb.unitWidth;
    const start = wb.offset - total / 2;
    const d = 0.12;
    for (let k = 0; k <= wb.units; k++) {
      b.box("woodLight", [0.07, wb.height, 0.1], f.at(start + k * wb.unitWidth, wb.height / 2, d), f.rotationY);
    }
    const seg = detail === 0 ? 5 : 8;
    for (let u = 0; u < wb.units; u++) {
      const cx = start + (u + 0.5) * wb.unitWidth;
      for (let y = 0.16; y < wb.height - 0.05; y += wb.rungSpacing) {
        b.cylinder("woodLight", 0.017, wb.unitWidth - 0.07, f.at(cx, y, d), [0, f.rotationY, Math.PI / 2], seg);
      }
    }
    b.collider([total / 2, wb.height / 2, 0.1], f.at(wb.offset, wb.height / 2, 0.1), f.rotationY);
  }
}

function buildHoops(b: GeometryBatch, gym: GymConfig) {
  for (const h of gym.hoops) {
    const f = wallFrame(gym, h.wall);
    const boardW = 1.8;
    const boardH = 1.05;
    const boardBottom = h.rimHeight - 0.15;
    const cy = boardBottom + boardH / 2;
    b.box("backboard", [boardW, boardH, 0.03], f.at(h.offset, cy, h.projection), f.rotationY);
    // Board markings (outline + shooter square)
    const line = 0.05;
    const dz = h.projection + 0.018;
    b.box("rim", [boardW, line, 0.005], f.at(h.offset, cy + boardH / 2 - line / 2, dz), f.rotationY);
    b.box("rim", [boardW, line, 0.005], f.at(h.offset, cy - boardH / 2 + line / 2, dz), f.rotationY);
    b.box("rim", [line, boardH, 0.005], f.at(h.offset - boardW / 2 + line / 2, cy, dz), f.rotationY);
    b.box("rim", [line, boardH, 0.005], f.at(h.offset + boardW / 2 - line / 2, cy, dz), f.rotationY);
    b.box("rim", [0.59, line, 0.005], f.at(h.offset, boardBottom + 0.15 + 0.45, dz), f.rotationY);
    b.box("rim", [0.59, line, 0.005], f.at(h.offset, boardBottom + 0.15, dz), f.rotationY);
    b.box("rim", [line, 0.45, 0.005], f.at(h.offset - 0.295, boardBottom + 0.375, dz), f.rotationY);
    b.box("rim", [line, 0.45, 0.005], f.at(h.offset + 0.295, boardBottom + 0.375, dz), f.rotationY);
    // Mounting arms
    for (const sx of [-0.6, 0.6]) {
      b.box("steel", [0.08, 0.08, h.projection], f.at(h.offset + sx, cy, h.projection / 2), f.rotationY);
      b.box("steel", [0.06, 0.06, Math.hypot(h.projection, 0.9)], f.at(h.offset + sx, cy - 0.45, h.projection / 2), f.rotationY);
    }
    // Rim + net
    const rimDist = h.projection + 0.15 + 0.225;
    const rimPos = f.at(h.offset, h.rimHeight, rimDist);
    b.add("rim", new THREE.TorusGeometry(0.225, 0.011, 6, 24), { position: rimPos, rotation: [Math.PI / 2, 0, 0] });
    b.box("rim", [0.12, 0.03, 0.17], f.at(h.offset, h.rimHeight, h.projection + 0.085), f.rotationY);
    b.add("plastic", new THREE.CylinderGeometry(0.22, 0.14, 0.42, 12, 1, true), {
      position: [rimPos[0], rimPos[1] - 0.22, rimPos[2]],
    });
    b.collider([boardW / 2, boardH / 2, 0.03], f.at(h.offset, cy, h.projection), f.rotationY);
  }
}

function buildProp(
  b: GeometryBatch,
  gym: GymConfig,
  p: PropSpec,
  detail: 0 | 1 | 2,
  scoreboards: GymFeature[],
  clocks: GymFeature[],
) {
  const r = p.rotation ?? 0;
  const base = p.position;
  switch (p.kind) {
    case "scoreboard":
      b.box("screen", [3.2, 1.4, 0.12], local(base, r, 0, 0, 0), r);
      b.box("steel", [3.3, 0.05, 0.14], local(base, r, 0, 0.72, 0), r);
      scoreboards.push({ position: local(base, r, 0, 0, 0.065), rotationY: r });
      break;
    case "clock":
      b.cylinder("steel", 0.33, 0.06, base, [0, r - Math.PI / 2, Math.PI / 2], 28);
      b.cylinder("plastic", 0.3, 0.065, local(base, r, 0, 0, 0.004), [0, r - Math.PI / 2, Math.PI / 2], 28);
      clocks.push({ position: local(base, r, 0, 0, 0.04), rotationY: r });
      break;
    case "matStack": {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const jitter = (i % 2 === 0 ? 1 : -1) * 0.03;
        b.box("mat", [2.0, 0.08, 1.0], local(base, r + jitter, jitter, 0.04 + i * 0.081, 0), r + jitter);
      }
      b.collider([1.02, (n * 0.081) / 2, 0.52], local(base, r, 0, (n * 0.081) / 2, 0), r);
      break;
    }
    case "vaultBox": {
      const seg = 5;
      for (let i = 0; i < seg; i++) {
        const k = i / seg;
        b.box("woodLight", [1.5 - k * 0.25, 0.19, 0.5 - k * 0.1], local(base, r, 0, 0.1 + i * 0.2, 0), r);
        b.box("skirting", [1.5 - k * 0.25 + 0.005, 0.012, 0.5 - k * 0.1 + 0.005], local(base, r, 0, 0.005 + i * 0.2, 0), r);
      }
      b.box("padding", [1.24, 0.08, 0.4], local(base, r, 0, 1.04, 0), r);
      b.collider([0.75, 0.54, 0.25], local(base, r, 0, 0.54, 0), r);
      break;
    }
    case "ballCart": {
      const w = 1.0;
      const d = 0.6;
      const h = 0.75;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) b.box("steel", [0.025, h, 0.025], local(base, r, (sx * w) / 2, h / 2 + 0.08, (sz * d) / 2), r);
      for (const y of [0.1, h + 0.08]) {
        b.box("steel", [w, 0.02, 0.02], local(base, r, 0, y, d / 2), r);
        b.box("steel", [w, 0.02, 0.02], local(base, r, 0, y, -d / 2), r);
        b.box("steel", [0.02, 0.02, d], local(base, r, w / 2, y, 0), r);
        b.box("steel", [0.02, 0.02, d], local(base, r, -w / 2, y, 0), r);
      }
      b.box("steel", [w, 0.01, d], local(base, r, 0, 0.1, 0), r);
      const count = detail === 0 ? 5 : 11;
      for (let i = 0; i < count; i++) {
        const bx = ((i * 0.37) % 0.8) - 0.4;
        const bz = ((i * 0.53) % 0.44) - 0.22;
        const by = 0.2 + Math.floor(i / 5) * 0.16 + (i % 3) * 0.03;
        const mat: MaterialId = i % 3 === 0 ? "rim" : i % 3 === 1 ? "plastic" : "mat";
        b.add(mat, new THREE.SphereGeometry(0.1 + (i % 2) * 0.02, 12, 8), { position: local(base, r, bx, by, bz) });
      }
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          b.cylinder("skirting", 0.04, 0.03, local(base, r, (sx * w) / 2, 0.04, (sz * d) / 2), [0, r, Math.PI / 2], 10);
      b.collider([w / 2, h / 2 + 0.05, d / 2], local(base, r, 0, h / 2 + 0.05, 0), r);
      break;
    }
    case "cones":
      for (let i = 0; i < 4; i++) {
        b.add("rim", new THREE.ConeGeometry(0.12, 0.3, 12, 1, true), { position: [base[0], base[1] + 0.15 + i * 0.05, base[2]] });
        b.add("rim", new THREE.CylinderGeometry(0.16, 0.16, 0.012, 4), { position: [base[0], base[1] + 0.006 + i * 0.05, base[2]] });
      }
      break;
    case "rings": {
      const H = gym.dimensions.height;
      for (const dx of [-0.25, 0.25]) {
        const x = base[0] + dx;
        b.cylinder("rope", 0.014, H - base[1], [x, (H + base[1]) / 2, base[2]], [0, 0, 0], 5);
        b.add("woodLight", new THREE.TorusGeometry(0.09, 0.014, 6, 16), { position: [x, base[1] - 0.09, base[2]] });
      }
      break;
    }
  }
}
