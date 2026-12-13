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

const _grey = new THREE.Color();
/** Greybox colour: same brightness, no hue (slightly flattened contrast). */
export function greyOf(color: THREE.ColorRepresentation) {
  _grey.set(color);
  const l = 0.2126 * _grey.r + 0.7152 * _grey.g + 0.0722 * _grey.b;
  const v = 0.18 + l * 0.7;
  return new THREE.Color(v, v, v);
}

export function createMaterial(spec: MaterialSpec, textures: boolean, greybox = false, hi = false): THREE.MeshStandardMaterial {
  if (greybox) {
    const g = new THREE.MeshStandardMaterial({
      color: spec.textures?.map?.includes("floor") ? greyOf("#c9a77c") : greyOf(spec.color),
      roughness: Math.max(0.6, spec.roughness),
      metalness: 0,
    });
    if (spec.emissive) {
      g.emissive = new THREE.Color("#ffffff");
      g.emissiveIntensity = spec.emissiveIntensity ?? 1;
    }
    if (spec.opacity !== undefined && spec.opacity < 1) {
      g.transparent = true;
      g.opacity = spec.opacity;
    }
    return g;
  }
  const base = { color: spec.color, roughness: spec.roughness, metalness: spec.metalness ?? 0 };
  // High quality: lacquered surfaces get a real clearcoat layer that mirrors the hall lights.
  const m: THREE.MeshStandardMaterial =
    hi && spec.clearcoat
      ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: spec.clearcoat, clearcoatRoughness: 0.08 })
      : new THREE.MeshStandardMaterial(base);
  if (!hi && spec.clearcoat) m.roughness = Math.max(0.2, spec.roughness - 0.08); // fake some gloss cheaply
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
    const res = (url: string) => (hi && t.hiRes ? url.replace(/\.jpg$/, "_2k.jpg") : url);
    if (t.map) m.map = loadTexture(res(t.map), true, done);
    if (t.normalMap) {
      m.normalMap = loadTexture(res(t.normalMap), false, done);
      const s = t.normalScale ?? 1;
      m.normalScale.set(s, s);
    }
    if (t.roughnessMap) m.roughnessMap = loadTexture(res(t.roughnessMap), false, done);
  } else if (t && !textures) {
    // Without textures, approximate the average colour of the texture.
    if (t.map?.includes("floor")) m.color.set("#c08a4e");
  }
  return m;
}

export function useGymMaterials(gym: GymConfig, textures: boolean, greybox = false, hi = false): Record<MaterialId, THREE.MeshStandardMaterial> {
  const materials = useMemo(() => {
    const out = {} as Record<MaterialId, THREE.MeshStandardMaterial>;
    for (const id of Object.keys(gym.materials) as MaterialId[]) out[id] = createMaterial(gym.materials[id], textures, greybox, hi);
    // Glass should not darken what's behind it and must not write depth for the frosted look.
    out.glass.depthWrite = true;
    return out;
  }, [gym, textures, greybox, hi]);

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

