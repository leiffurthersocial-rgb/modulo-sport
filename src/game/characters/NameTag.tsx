"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getSettings } from "@/stores/settingsStore";

const cache = new Map<string, THREE.CanvasTexture>();
const W = 256;
const H = 64;

/** Pill-shaped label: team-coloured dot + name. Cached per name/colour. */
function tagTexture(name: string, color: string): THREE.CanvasTexture {
  const key = `${name}|${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.font = "700 34px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  const textW = Math.min(W - 70, g.measureText(name).width);
  const pillW = textW + 62;
  const x0 = (W - pillW) / 2;
  g.fillStyle = "rgba(12,14,17,0.62)";
  g.beginPath();
  g.roundRect(x0, 8, pillW, H - 16, (H - 16) / 2);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(x0 + 24, H / 2, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f4f4f0";
  g.textBaseline = "middle";
  g.fillText(name, x0 + 42, H / 2 + 1, textW);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

const _w = new THREE.Vector3();

/**
 * Classmate's name floating above their head. Keeps a constant on-screen size,
 * fades out right next to the camera and can be switched off in Settings.
 */
export function NameTag({ name, color, y }: { name: string; color: string; y: number }) {
  const sprite = useRef<THREE.Sprite>(null);
  const mat = useMemo(
    () => new THREE.SpriteMaterial({ map: tagTexture(name, color), transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false }),
    [name, color],
  );
  useFrame(({ camera }) => {
    const s = sprite.current;
    if (!s) return;
    if (!getSettings().nameTags) {
      s.visible = false;
      return;
    }
    s.getWorldPosition(_w);
    const d = _w.distanceTo(camera.position);
    const a = THREE.MathUtils.clamp((d - 2.6) / 1.6, 0, 1);
    mat.opacity = a * 0.95;
    s.visible = a > 0.02;
  });
  return <sprite ref={sprite} material={mat} position-y={y} scale={[0.19, 0.0475, 1]} renderOrder={20} />;
}
