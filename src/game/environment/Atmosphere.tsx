"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { GymConfig } from "./gymTypes";

/** Sunlight direction through the north windows (into the hall, downward). */
const SUN = new THREE.Vector3(0.18, -0.74, 0.65).normalize();

/**
 * Hall atmosphere: soft sun shafts slanting in through the high north windows
 * and slow dust motes floating in the air. Both are single additive draw
 * calls with no lighting cost.
 */
export function Atmosphere({ gym, detail }: { gym: GymConfig; detail: number }) {
  return (
    <group>
      <SunShafts gym={gym} />
      <Dust gym={gym} count={detail >= 2 ? 900 : 450} />
    </group>
  );
}

function SunShafts({ gym }: { gym: GymConfig }) {
  const geo = useMemo(() => {
    const W = gym.dimensions.width;
    const T = gym.dimensions.wallThickness;
    const pos: number[] = [];
    const col: number[] = [];
    const top = new THREE.Color("#fff1d6");
    const bottom = new THREE.Color("#000000");
    const z0 = -W / 2 + T / 2 + 0.05;
    const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ca: THREE.Color, cb: THREE.Color) => {
      // a,b at the window (bright); c,d on the floor (dark).
      for (const [p, cc] of [
        [a, ca],
        [b, ca],
        [c, cb],
        [a, ca],
        [c, cb],
        [d, cb],
      ] as const) {
        pos.push(p.x, p.y, p.z);
        col.push(cc.r, cc.g, cc.b);
      }
    };
    const toFloor = (p: THREE.Vector3) => p.clone().addScaledVector(SUN, p.y / -SUN.y);
    for (const w of gym.windows) {
      if (w.wall !== "north") continue;
      // Slightly inset from the frame so the shaft starts on the glass.
      const x0 = w.offset - w.width / 2 + 0.15;
      const x1 = w.offset + w.width / 2 - 0.15;
      const y0 = w.sillHeight + 0.1;
      const y1 = w.sillHeight + w.height - 0.1;
      const c = [new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y0, z0), new THREE.Vector3(x1, y1, z0), new THREE.Vector3(x0, y1, z0)];
      const f = c.map(toFloor);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        quad(c[i], c[j], f[j], f[i], top, bottom);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [gym]);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh geometry={geo} material={mat} renderOrder={2} frustumCulled={false} />;
}

function Dust({ gym, count }: { gym: GymConfig; count: number }) {
  const { length: L, width: W, height: H } = gym.dimensions;
  const points = useRef<THREE.Points>(null);
  const data = useMemo(() => {
    const base = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      base[i * 3] = (Math.random() - 0.5) * (L - 1);
      base[i * 3 + 1] = 0.4 + Math.random() * (H - 1.2);
      base[i * 3 + 2] = (Math.random() - 0.5) * (W - 1);
      phase[i] = Math.random() * 100;
    }
    return { base, phase, pos: new Float32Array(base) };
  }, [count, L, W, H]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(data.pos, 3));
    return g;
  }, [data]);
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: "#fff3dc",
        size: 0.022,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.12;
    const { base, phase, pos } = data;
    for (let i = 0; i < count; i++) {
      const p = phase[i];
      pos[i * 3] = base[i * 3] + Math.sin(t + p) * 0.6;
      pos[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.7 + p * 1.3) * 0.35;
      pos[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.8 + p * 0.7) * 0.6;
    }
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  });
  return <points ref={points} geometry={geo} material={mat} frustumCulled={false} />;
}
