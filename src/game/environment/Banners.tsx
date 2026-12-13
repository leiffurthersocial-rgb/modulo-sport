"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { GymConfig } from "./gymTypes";

interface BannerDef {
  /** Big words, one per line. */
  lines: string[];
  small: string;
  bg: string;
  fg: string;
  stripe: string;
}

const BANNERS: BannerDef[] = [
  { lines: ["FAIR", "PLAY"], small: "RESPECT · TEAM · GAME", bg: "#1f3f86", fg: "#ffffff", stripe: "#c6ff3d" },
  { lines: ["PE", "CLASS"], small: "SEASON 1", bg: "#c6ff3d", fg: "#141a12", stripe: "#1f3f86" },
  { lines: ["GIVE", "100%"], small: "EVERY RALLY · EVERY SHOT", bg: "#e8743b", fg: "#ffffff", stripe: "#1c2433" },
  { lines: ["TEAM", "WORK"], small: "PASS · MOVE · SCORE", bg: "#1c2433", fg: "#ffffff", stripe: "#e8743b" },
  { lines: ["MODULO", "SPORT"], small: "HALL RULES: HAVE FUN", bg: "#ffffff", fg: "#1f3f86", stripe: "#e8743b" },
];

/** Paints one pennant (512×1024) with a notched tail on a transparent canvas. */
function paint(def: BannerDef): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 1024;
  const g = c.getContext("2d");
  if (!g) return null;
  // Pennant shape with a V-notch at the bottom.
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(512, 0);
  g.lineTo(512, 900);
  g.lineTo(256, 1010);
  g.lineTo(0, 900);
  g.closePath();
  g.fillStyle = def.bg;
  g.fill();
  g.save();
  g.clip();
  // Fabric: subtle vertical gradient and weave.
  const grad = g.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, "rgba(255,255,255,0.10)");
  grad.addColorStop(1, "rgba(0,0,0,0.18)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 1024);
  for (let y = 0; y < 1024; y += 4) {
    g.fillStyle = `rgba(0,0,0,${0.025 + (y % 8 === 0 ? 0.02 : 0)})`;
    g.fillRect(0, y, 512, 1);
  }
  // Top hem and side stripe.
  g.fillStyle = def.stripe;
  g.fillRect(0, 0, 512, 60);
  g.fillRect(0, 820, 512, 26);
  g.fillStyle = "rgba(0,0,0,0.25)";
  g.fillRect(0, 60, 512, 6);
  // Words.
  g.fillStyle = def.fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const n = def.lines.length;
  for (let i = 0; i < n; i++) {
    const text = def.lines[i];
    let size = 190;
    g.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    while (g.measureText(text).width > 440 && size > 60) {
      size -= 8;
      g.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    }
    g.fillText(text, 256, 300 + (i - (n - 1) / 2) * 210);
  }
  g.font = `700 30px system-ui, -apple-system, "Segoe UI", sans-serif`;
  g.globalAlpha = 0.85;
  g.fillText(def.small, 256, 740);
  g.globalAlpha = 1;
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Slightly waved cloth plane (1.3 × 2.6 m), pivot at the top edge. */
function bannerGeometry() {
  const g = new THREE.PlaneGeometry(1.3, 2.6, 12, 16);
  g.translate(0, -1.3, 0);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    p.setZ(i, Math.sin(x * 4.2 + y * 1.3) * 0.025 * (-y / 2.6 + 0.3));
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Hanging school pennants on the bare upper walls: generic, made-up slogans in
 * the game's colours (no real school or club branding).
 */
export function Banners({ gym }: { gym: GymConfig }) {
  const { length: L, width: W, wallThickness: T } = gym.dimensions;
  const geo = useMemo(bannerGeometry, []);
  const mats = useMemo(
    () =>
      BANNERS.map((b) => {
        const map = paint(b);
        return new THREE.MeshStandardMaterial({ map, color: map ? "#ffffff" : b.bg, roughness: 0.92, side: THREE.DoubleSide, transparent: true, alphaTest: 0.5 });
      }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mats.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    },
    [geo, mats],
  );
  const inset = T / 2 + 0.06;
  const top = 5.6;
  const placements: Array<{ pos: [number, number, number]; rotY: number; mat: number }> = [
    // South wall, between the high windows, above the storage doors.
    { pos: [-7.4, top, W / 2 - inset], rotY: Math.PI, mat: 0 },
    { pos: [0, top, W / 2 - inset], rotY: Math.PI, mat: 4 },
    { pos: [7.4, top, W / 2 - inset], rotY: Math.PI, mat: 2 },
    // End walls, either side of the backboards.
    { pos: [-L / 2 + inset, top + 0.4, -5.6], rotY: Math.PI / 2, mat: 1 },
    { pos: [L / 2 - inset, top + 0.4, 5.6], rotY: -Math.PI / 2, mat: 3 },
  ];
  return (
    <group>
      {placements.map((p, i) => (
        <mesh key={i} geometry={geo} material={mats[p.mat]} position={p.pos} rotation={[0, p.rotY, 0]} receiveShadow />
      ))}
    </group>
  );
}
