"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { GymConfig, MaterialId, MaterialSpec } from "./gymTypes";

/**
 * Builds the hall's materials from the config. Textures are loaded
 * asynchronously (no suspense flash) and only when the quality preset allows.
 * Swapping the hall's look = editing `materials` in the gym config.
 */

const loader = typeof window !== "undefined" ? new THREE.TextureLoader() : null;
const textureCache = new Map<string, THREE.Texture>();

function loadTexture(url: string, srgb: boolean, onLoad: () => void): THREE.Texture | null {
  if (!loader) return null;
  const key = `${url}|${srgb}`;
  const cached = textureCache.get(key);
  if (cached) {
    queueMicrotask(onLoad);
    return cached;
  }
  const tex = loader.load(url, onLoad);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

export function createMaterial(spec: MaterialSpec, textures: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0,
  });
  if (spec.emissive) {
    m.emissive = new THREE.Color(spec.emissive);
    m.emissiveIntensity = spec.emissiveIntensity ?? 1;
  }
  if (spec.opacity !== undefined && spec.opacity < 1) {
    m.transparent = true;
    m.opacity = spec.opacity;
  }
  const t = spec.textures;
  if (textures && t) {
    const done = () => (m.needsUpdate = true);
    if (t.map) m.map = loadTexture(t.map, true, done);
    if (t.normalMap) {
      m.normalMap = loadTexture(t.normalMap, false, done);
      const s = t.normalScale ?? 1;
      m.normalScale.set(s, s);
    }
    if (t.roughnessMap) m.roughnessMap = loadTexture(t.roughnessMap, false, done);
  } else if (t && !textures) {
    // Without textures, approximate the average colour of the texture.
    if (t.map?.includes("floor")) m.color.set("#c9a77c");
  }
  return m;
}

export function useGymMaterials(gym: GymConfig, textures: boolean): Record<MaterialId, THREE.MeshStandardMaterial> {
  const materials = useMemo(() => {
    const out = {} as Record<MaterialId, THREE.MeshStandardMaterial>;
    for (const id of Object.keys(gym.materials) as MaterialId[]) out[id] = createMaterial(gym.materials[id], textures);
    // Glass should not darken what's behind it and must not write depth for the frosted look.
    out.glass.depthWrite = true;
    return out;
  }, [gym, textures]);

  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  return materials;
}

/** Materials that should not cast shadows (thin / emissive / overhead parts). */
export const NO_SHADOW_CAST: ReadonlySet<MaterialId> = new Set<MaterialId>([
  "floor",
  "ceiling",
  "glass",
  "lightFixture",
  "exitSign",
  "skirting",
  "wall",
  "wallLower",
  "beam",
  "windowFrame",
]);
