import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MaterialId, Vec3Tuple } from "./gymTypes";

/**
 * GeometryBatch collects many small static pieces (boxes, cylinders…) and
 * merges them into ONE mesh per material. A full hall with hundreds of
 * parts renders in a handful of draw calls — important for iPad Safari.
 *
 * It also records simple cuboid colliders alongside the visuals so the
 * physics shape of the hall is generated from the same source.
 */

export interface ColliderBox {
  halfExtents: Vec3Tuple;
  position: Vec3Tuple;
  rotationY: number;
}

export interface Transform {
  position: Vec3Tuple;
  rotation?: Vec3Tuple; // Euler XYZ
}

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

/** Box with UVs in world units (u,v = metres / tileSize) so textures never stretch. */
export function worldBox(w: number, h: number, d: number, tile = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z (4 vertices each)
  const dims: Array<[number, number]> = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * su) / tile, (uv.getY(idx) * sv) / tile);
    }
  }
  return g;
}

export class GeometryBatch {
  private parts = new Map<MaterialId, THREE.BufferGeometry[]>();
  readonly colliders: ColliderBox[] = [];

  /** Texture tile size (metres) per material, used when a box gives none. */
  constructor(private tiles: Partial<Record<MaterialId, number>> = {}) {}

  add(material: MaterialId, geometry: THREE.BufferGeometry, t: Transform, rotationY = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (geometry !== g) geometry.dispose();
    const [rx, ry, rz] = t.rotation ?? [0, 0, 0];
    tmpEuler.set(rx, ry + rotationY, rz);
    tmpQuat.setFromEuler(tmpEuler);
    tmpPos.set(...t.position);
    tmpMatrix.compose(tmpPos, tmpQuat, ONE);
    g.applyMatrix4(tmpMatrix);
    // Normalise attribute set so every part can be merged.
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    }
    if (!g.attributes.uv) {
      g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    const list = this.parts.get(material) ?? [];
    list.push(g);
    this.parts.set(material, list);
  }

  box(material: MaterialId, size: Vec3Tuple, position: Vec3Tuple, rotationY = 0, tile?: number) {
    this.add(material, worldBox(size[0], size[1], size[2], tile ?? this.tiles[material] ?? 1), { position }, rotationY);
  }

  cylinder(
    material: MaterialId,
    radius: number,
    length: number,
    position: Vec3Tuple,
    rotation: Vec3Tuple = [0, 0, 0],
    segments = 10,
    radiusBottom = radius,
  ) {
    this.add(material, new THREE.CylinderGeometry(radius, radiusBottom, length, segments), { position, rotation });
  }

  collider(halfExtents: Vec3Tuple, position: Vec3Tuple, rotationY = 0) {
    this.colliders.push({ halfExtents, position, rotationY });
  }

  /** Box that is both rendered and solid. */
  solidBox(material: MaterialId, size: Vec3Tuple, position: Vec3Tuple, rotationY = 0, tile?: number) {
    this.box(material, size, position, rotationY, tile);
    this.collider([size[0] / 2, size[1] / 2, size[2] / 2], position, rotationY);
  }

  build(): Map<MaterialId, THREE.BufferGeometry> {
    const out = new Map<MaterialId, THREE.BufferGeometry>();
    for (const [mat, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
        merged.computeBoundingBox();
        out.set(mat, merged);
      }
    }
    this.parts.clear();
    return out;
  }
}

/** Rotate a local (x, z) offset by `rotY` and add to a base position. */
export function local(base: Vec3Tuple, rotY: number, x: number, y: number, z: number): Vec3Tuple {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [base[0] + x * c + z * s, base[1] + y, base[2] - x * s + z * c];
}
