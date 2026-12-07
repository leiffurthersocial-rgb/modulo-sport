import * as THREE from "three";

/**
 * Procedural sports-ball meshes with real panel layouts: colours are vertex
 * colours and the seams are actual grooves in the geometry, so the ball reads
 * as a ball even in greybox mode and costs a single draw call.
 */

const _c = new THREE.Color();
const SEAM = new THREE.Color("#3a3c40");

const smooth = (e0: number, e1: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Volleyball: 18 panels — each face of a cube carries three parallel strips,
 * and neighbouring faces run perpendicular, projected onto the sphere.
 * `colors` cycles over the three strips of every face (e.g. white / blue / yellow).
 */
export function volleyballGeometry(radius: number, colors: string[], n = 30): THREE.BufferGeometry {
  const pal = colors.map((c) => new THREE.Color(c));
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const third = n / 3;
  const v = new THREE.Vector3();
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [1, -1]) {
      const base = pos.length / 3;
      const ua = (axis + 1) % 3; // strips run along this axis
      const wa = (axis + 2) % 3; // and are stacked along this one
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n; j++) {
          const su = -1 + (2 * i) / n;
          const sw = -1 + (2 * j) / n;
          // Equal-angle cube → sphere mapping keeps panels even.
          const p = [0, 0, 0];
          p[axis] = sign;
          p[ua] = Math.tan((su * Math.PI) / 4);
          p[wa] = Math.tan((sw * Math.PI) / 4);
          v.set(p[0], p[1], p[2]).normalize();
          // Distance (in face units) to the nearest seam: strip borders and cube edges.
          const d = Math.min(Math.abs(sw + 1 / 3), Math.abs(sw - 1 / 3), 1 - Math.abs(sw), 1 - Math.abs(su));
          const groove = 1 - smooth(0, 2.2 / n, d);
          v.multiplyScalar(radius * (1 - 0.018 * groove));
          pos.push(v.x, v.y, v.z);
          const strip = Math.min(2, Math.floor(j / third));
          _c.copy(pal[(strip + axis) % pal.length]).lerp(SEAM, groove * 0.7);
          col.push(_c.r, _c.g, _c.b);
        }
      }
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const a = base + i * (n + 1) + j;
          const b = a + n + 1;
          if (sign > 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
          else idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
  }
  return finish(pos, col, idx);
}

/**
 * 32-panel ball (12 pentagons + 20 hexagons, the classic handball / football
 * layout). Panels come from a weighted Voronoi on the sphere around the
 * icosahedron's vertices (pentagons) and face centres (hexagons).
 * `paint(point, kind, centre)` colours each surface point (unit sphere), so
 * graphics can run across panels like on a modern match ball.
 */
export function panelBallGeometry(
  radius: number,
  paint: (point: THREE.Vector3, kind: "pent" | "hex", centre: THREE.Vector3, out: THREE.Color) => void,
  detail = 36,
): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const ip = ico.getAttribute("position");
  const pents: THREE.Vector3[] = [];
  const hexes: THREE.Vector3[] = [];
  const key = (x: THREE.Vector3) => `${x.x.toFixed(3)},${x.y.toFixed(3)},${x.z.toFixed(3)}`;
  const seen = new Set<string>();
  for (let i = 0; i < ip.count; i += 3) {
    const tri = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(ip, i + k).normalize());
    for (const p of tri) {
      if (!seen.has(key(p))) {
        seen.add(key(p));
        pents.push(p);
      }
    }
    hexes.push(tri[0].clone().add(tri[1]).add(tri[2]).normalize());
  }
  ico.dispose();
  // Angular circumradii of the truncated icosahedron's faces.
  const centres = [...pents.map((c) => ({ c, kind: "pent" as const, r: 0.3504 })), ...hexes.map((c) => ({ c, kind: "hex" as const, r: 0.4063 }))];

  const sphere = new THREE.IcosahedronGeometry(1, detail);
  const sp = sphere.getAttribute("position");
  // Weld so the grooves stay watertight and normals are smooth.
  const merged = mergeByPosition(sp);
  const pos: number[] = [];
  const col: number[] = [];
  const v = new THREE.Vector3();
  for (const p of merged.points) {
    v.copy(p).normalize();
    let b1 = Infinity;
    let b2 = Infinity;
    let best = 0;
    for (let k = 0; k < centres.length; k++) {
      const s = v.angleTo(centres[k].c) / centres[k].r;
      if (s < b1) {
        b2 = b1;
        b1 = s;
        best = k;
      } else if (s < b2) b2 = s;
    }
    const groove = 1 - smooth(0, 0.05, b2 - b1);
    paint(v, centres[best].kind, centres[best].c, _c);
    _c.lerp(SEAM, groove * 0.75);
    v.multiplyScalar(radius * (1 - 0.02 * groove));
    pos.push(v.x, v.y, v.z);
    col.push(_c.r, _c.g, _c.b);
  }
  sphere.dispose();
  return finish(pos, col, merged.index);
}

function mergeByPosition(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const map = new Map<string, number>();
  const points: THREE.Vector3[] = [];
  const index: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < attr.count; i++) {
    p.fromBufferAttribute(attr, i);
    const k = `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`;
    let id = map.get(k);
    if (id === undefined) {
      id = points.length;
      map.set(k, id);
      points.push(p.clone());
    }
    index.push(id);
  }
  return { points, index };
}

function finish(pos: number[], col: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  // Spherical UVs so tiling detail maps (leather grain) still work.
  const uv: number[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const r = Math.hypot(x, y, z) || 1;
    uv.push(0.5 + Math.atan2(z, x) / (2 * Math.PI), 0.5 + Math.asin(y / r) / Math.PI);
  }
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
