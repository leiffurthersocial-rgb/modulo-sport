import * as THREE from "three";

/**
 * Hairstyles the base pack doesn't have, generated as a shell fitted to the
 * model's own head and parented to the head bone (worn over Hair_Buzzed, which
 * keeps the sides tight). Selected in a character's `appearance.hair` by name.
 *
 * The head surface is sampled from the skinned rest pose into a radial map
 * around the head centre; each style then says how thick the hair is in each
 * direction and how far down it reaches (fringe over the forehead, nape at the
 * back), with chunky noise so it reads as strands rather than a helmet.
 */
export const PROCEDURAL_HAIR = ["Proc_Fringe", "Proc_Modcut"] as const;
export type ProceduralHairId = (typeof PROCEDURAL_HAIR)[number];

export function isProceduralHair(name: string): name is ProceduralHairId {
  return (PROCEDURAL_HAIR as readonly string[]).includes(name);
}

interface HeadFrame {
  centre: THREE.Vector3;
  /** Eye line and brow line heights (model space). */
  eyeY: number;
  /** Half the distance between the eyes' outer edges. */
  eyeHalf: number;
  frontZ: number;
  radial: (az: number, el: number) => number;
}

interface Style {
  /** Shell thickness (m) in a direction; az 0 = front, el in radians (up = π/2). */
  thickness: (az: number, el: number, h: HeadFrame) => number;
  /** Lowest point of the hair (model-space y) around the head, given az. */
  bottom: (az: number, h: HeadFrame, strand: number) => number;
  /** How strongly strands clump (0 = smooth). */
  clump: number;
  /** Strands per revolution. */
  strands: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 at the front, 1 at the back. */
const backness = (az: number) => (1 - Math.cos(az)) / 2;
/** 1 at the sides, 0 front/back. */
const sideness = (az: number) => Math.abs(Math.sin(az));

const STYLES: Record<ProceduralHairId, Style> = {
  // Short straight fringe combed forward, ending just above the brows.
  Proc_Fringe: {
    thickness: (az, el) => 0.009 + 0.008 * smooth(0.2, 1.2, el) - 0.003 * sideness(az),
    bottom: (az, h, strand) => {
      const front = 1 - smooth(0.55, 1.35, Math.abs(az)); // fringe region
      const fringeY = h.eyeY + 0.03 + strand * 0.012;
      const sideY = h.eyeY + 0.045;
      const backY = h.eyeY - 0.03;
      const rest = sideY + (backY - sideY) * smooth(0.3, 1, backness(az));
      return fringeY * front + rest * (1 - front);
    },
    clump: 0.25,
    strands: 46,
  },
  // Modcut: lots of messy volume on top, heavy fringe falling over the
  // forehead, short sides, a bit longer at the nape.
  Proc_Modcut: {
    thickness: (az, el) => 0.011 + 0.028 * smooth(0.15, 1.1, el) * (1 - 0.35 * sideness(az)) + 0.008 * (1 - smooth(0.0, 0.9, Math.abs(az))),
    bottom: (az, h, strand) => {
      const front = 1 - smooth(0.6, 1.45, Math.abs(az));
      const fringeY = h.eyeY + 0.028 + strand * 0.014;
      const sideY = h.eyeY + 0.05;
      const backY = h.eyeY - 0.06 + strand * 0.01;
      const rest = sideY + (backY - sideY) * smooth(0.45, 1, backness(az));
      return fringeY * front + rest * (1 - front);
    },
    clump: 0.6,
    strands: 34,
  },
};

// ---------------------------------------------------------------- head sampling
const AZ_BINS = 72;
const EL_BINS = 40;
const EL_MIN = -0.9;
const EL_MAX = Math.PI / 2;

function sampleHead(root: THREE.Object3D, eyes: THREE.Mesh, meshes: THREE.Mesh[]): HeadFrame {
  root.updateMatrixWorld(true);
  const eyeBox = skinnedBox(eyes);
  const eyeC = eyeBox.getCenter(new THREE.Vector3());
  // Head centre: behind the eyes, a little above them.
  const centre = new THREE.Vector3(eyeC.x, eyeC.y + 0.035, eyeBox.min.z - 0.075);
  const map = new Float32Array(AZ_BINS * EL_BINS);
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute("position");
    const sk = m as THREE.SkinnedMesh;
    for (let i = 0; i < pos.count; i++) {
      if (sk.isSkinnedMesh) sk.getVertexPosition(i, v);
      else v.fromBufferAttribute(pos, i);
      v.applyMatrix4(m.matrixWorld).sub(centre);
      const r = v.length();
      if (r > 0.17 || r < 0.03) continue;
      const el = Math.asin(v.y / r);
      if (el < EL_MIN) continue;
      const az = Math.atan2(v.x, v.z);
      const ai = Math.floor(((az + Math.PI) / (2 * Math.PI)) * AZ_BINS) % AZ_BINS;
      const ei = Math.min(EL_BINS - 1, Math.floor(((el - EL_MIN) / (EL_MAX - EL_MIN)) * EL_BINS));
      const k = ei * AZ_BINS + ai;
      if (r > map[k]) map[k] = r;
    }
  }
  // Fill holes (bins no vertex landed in) from neighbours, then soften.
  for (let pass = 0; pass < 12; pass++) {
    let holes = 0;
    for (let e = 0; e < EL_BINS; e++)
      for (let a = 0; a < AZ_BINS; a++) {
        const k = e * AZ_BINS + a;
        if (map[k] > 0) continue;
        holes++;
        let s = 0;
        let n = 0;
        for (const [de, da] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const ee = e + de;
          if (ee < 0 || ee >= EL_BINS) continue;
          const kk = ee * AZ_BINS + ((a + da + AZ_BINS) % AZ_BINS);
          if (map[kk] > 0) {
            s += map[kk];
            n++;
          }
        }
        if (n) map[k] = s / n;
      }
    if (!holes) break;
  }
  const blurred = new Float32Array(map.length);
  for (let e = 0; e < EL_BINS; e++)
    for (let a = 0; a < AZ_BINS; a++) {
      let mx = 0;
      for (let de = -1; de <= 1; de++)
        for (let da = -1; da <= 1; da++) {
          const ee = Math.min(EL_BINS - 1, Math.max(0, e + de));
          mx = Math.max(mx, map[ee * AZ_BINS + ((a + da + AZ_BINS) % AZ_BINS)]);
        }
      blurred[e * AZ_BINS + a] = mx || 0.1;
    }
  const radial = (az: number, el: number) => {
    const fa = (((az + Math.PI) / (2 * Math.PI)) * AZ_BINS - 0.5 + AZ_BINS) % AZ_BINS;
    const fe = Math.min(EL_BINS - 1.001, Math.max(0, ((el - EL_MIN) / (EL_MAX - EL_MIN)) * EL_BINS - 0.5));
    const a0 = Math.floor(fa);
    const e0 = Math.floor(fe);
    const ta = fa - a0;
    const te = fe - e0;
    const g = (e: number, a: number) => blurred[e * AZ_BINS + (a % AZ_BINS)];
    const top = g(e0 + 1, a0) * (1 - ta) + g(e0 + 1, a0 + 1) * ta;
    const bot = g(e0, a0) * (1 - ta) + g(e0, a0 + 1) * ta;
    return bot * (1 - te) + top * te;
  };
  return { centre, eyeY: eyeC.y, eyeHalf: (eyeBox.max.x - eyeBox.min.x) / 2, frontZ: eyeBox.max.z, radial };
}

function skinnedBox(m: THREE.Mesh) {
  const sk = m as THREE.SkinnedMesh;
  if (sk.isSkinnedMesh) {
    sk.computeBoundingBox();
    return sk.boundingBox!.clone().applyMatrix4(m.matrixWorld);
  }
  m.geometry.computeBoundingBox();
  return m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
}

// ---------------------------------------------------------------- shell
/** Cheap deterministic value noise. */
function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function buildShell(h: HeadFrame, style: Style): THREE.BufferGeometry {
  const cols = 120;
  const rows = 40;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const dir = new THREE.Vector3();
  const elAt = (az: number, y: number) => {
    // Elevation where the head surface reaches height y (two fixed-point steps).
    let el = 0;
    for (let i = 0; i < 4; i++) {
      const r = h.radial(az, el);
      el = Math.asin(Math.max(-0.99, Math.min(0.99, (y - h.centre.y) / r)));
    }
    return Math.max(EL_MIN + 0.02, el);
  };
  // Strand noise per column: clumps of hair with jagged tips.
  const strandOf = (c: number) => {
    const s = (c / cols) * style.strands;
    const i = Math.floor(s);
    const f = s - i;
    const a = hash(i);
    const b = hash(i + 1);
    return a + (b - a) * f * f * (3 - 2 * f);
  };
  // Rows: 0 = crown, rows = bottom edge (outer), rows + 1 = bottom edge tucked under.
  for (let c = 0; c <= cols; c++) {
    const az = (c / cols) * Math.PI * 2 - Math.PI;
    const strand = strandOf(c);
    const elBottom = elAt(az, style.bottom(az, h, strand));
    for (let r = 0; r <= rows + 1; r++) {
      const t = Math.min(1, r / rows);
      const el = EL_MAX - 0.0001 - (EL_MAX - elBottom) * Math.pow(t, 0.9);
      const base = h.radial(az, el);
      const clump = 1 + style.clump * (strand - 0.5) * (0.4 + 0.6 * t);
      let th = style.thickness(az, el, h) * clump;
      // The edge thins out to the scalp so it reads as hair tips, not a rim.
      th *= 0.35 + 0.65 * (1 - smooth(0.75, 1, t));
      if (r === rows + 1) th = 0.0015;
      const R = base + th;
      dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      pos.push(h.centre.x + dir.x * R, h.centre.y + dir.y * R, h.centre.z + dir.z * R);
      // Darker in the gaps between clumps and towards the roots.
      const shade = 0.78 + 0.22 * strand - 0.12 * (r === rows + 1 ? 1 : 0);
      col.push(shade, shade, shade);
    }
  }
  const W = rows + 2;
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows + 1; r++) {
      const a = c * W + r;
      const b = (c + 1) * W + r;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const geoCache = new WeakMap<object, Map<ProceduralHairId, THREE.BufferGeometry>>();

/**
 * Adds the procedural hairstyles named in `ids` to a cloned avatar.
 * `source` (the shared GLTF scene) keys the geometry cache.
 */
export function addProceduralHair(
  source: object,
  root: THREE.Object3D,
  ids: ProceduralHairId[],
  color: string,
  eyes: THREE.Mesh | undefined,
  head: THREE.Object3D | undefined,
  headMeshes: THREE.Mesh[],
) {
  if (!eyes || !head || !ids.length) return;
  let cache = geoCache.get(source);
  if (!cache) geoCache.set(source, (cache = new Map()));
  let frame: HeadFrame | null = null;
  for (const id of ids) {
    let geo = cache.get(id);
    if (!geo) {
      frame ??= sampleHead(root, eyes, headMeshes);
      geo = buildShell(frame, STYLES[id]);
      cache.set(id, geo);
    }
    // Slightly darker than the flat colour so it matches the textured pack hair.
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.72), vertexColors: true, roughness: 0.85, metalness: 0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = id;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    root.updateMatrixWorld(true);
    root.add(mesh);
    head.attach(mesh);
  }
}
