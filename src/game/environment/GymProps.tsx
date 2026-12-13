"use client";

import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { GymConfig } from "./gymTypes";

const CHAIR = "/assets/models/props/SchoolChair_01.glb";
const SIGN = "/assets/models/props/WetFloorSign_01.glb";
const EXTINGUISHER = "/assets/models/props/korean_fire_extinguisher_01.glb";

type Placement = { url: string; pos: [number, number, number]; rotY: number };

/**
 * Lived-in details (CC0 Poly Haven props): a row of school chairs by the
 * changing rooms, fire extinguishers by the doors and a wet-floor sign.
 * Cosmetic only (no colliders), kept against the walls outside the courts.
 * Not rendered on low quality.
 */
export function GymProps({ gym, shadows }: { gym: GymConfig; shadows: boolean }) {
  const { width: W, length: L, wallThickness: T } = gym.dimensions;
  const placements = useMemo<Placement[]>(() => {
    const southZ = W / 2 - T / 2 - 0.45;
    const out: Placement[] = [];
    // Chairs: two loose rows between the changing-room doors and the storage doors, facing the court.
    for (const [x0, n] of [
      [-11.2, 5],
      [7.4, 4],
    ] as const) {
      for (let i = 0; i < n; i++) {
        const jitter = Math.sin(i * 12.9 + x0) * 0.12;
        out.push({ url: CHAIR, pos: [x0 + i * 0.72, 0, southZ + jitter * 0.4], rotY: Math.PI + jitter });
      }
    }
    // Extinguishers beside the changing-room doors and the emergency exit.
    out.push({ url: EXTINGUISHER, pos: [-14.6, 0, W / 2 - T / 2 - 0.2], rotY: Math.PI });
    out.push({ url: EXTINGUISHER, pos: [14.6, 0, W / 2 - T / 2 - 0.2], rotY: Math.PI });
    out.push({ url: EXTINGUISHER, pos: [-L / 2 + T / 2 + 0.2, 0, 5.4], rotY: Math.PI / 2 });
    // Somebody mopped by changing room B.
    out.push({ url: SIGN, pos: [12.3, 0, W / 2 - T / 2 - 0.9], rotY: 2.6 });
    return out;
  }, [W, L, T]);

  return (
    <group>
      {placements.map((p, i) => (
        <Prop key={i} {...p} shadows={shadows} />
      ))}
    </group>
  );
}

function Prop({ url, pos, rotY, shadows }: Placement & { shadows: boolean }) {
  const gltf = useGLTF(url);
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = shadows;
        m.receiveShadow = shadows;
      }
    });
    return o;
  }, [gltf, shadows]);
  return <primitive object={obj} position={pos} rotation={[0, rotY, 0]} />;
}

useGLTF.preload(CHAIR);
useGLTF.preload(SIGN);
useGLTF.preload(EXTINGUISHER);
