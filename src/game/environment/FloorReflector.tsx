"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshReflectorMaterial } from "@react-three/drei";
import * as THREE from "three";
import type { GymConfig } from "./gymTypes";

/**
 * High quality only: a planar reflection layer on the lacquered floor, so
 * players, goals and lights mirror softly in the wood like a real sports
 * hall. Sits just above the floor box and below the painted court layers.
 * Costs one extra (half-resolution, blurred) scene render per frame.
 */
export function FloorReflector({ gym, floor }: { gym: GymConfig; floor: THREE.MeshStandardMaterial }) {
  const { length: L, width: W } = gym.dimensions;
  const tile = gym.materials.floor.textures?.tileSize ?? 2.6;
  const maps = useMemo(() => {
    const rep = (t: THREE.Texture | null) => {
      if (!t) return null;
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(L / tile, W / tile);
      c.needsUpdate = true;
      return c;
    };
    return { map: rep(floor.map), normalMap: rep(floor.normalMap), roughnessMap: rep(floor.roughnessMap) };
  }, [floor, L, W, tile]);
  useEffect(() => () => Object.values(maps).forEach((t) => t?.dispose()), [maps]);
  // The floor textures stream in; re-upload each repeat-clone once its image exists.
  const uploaded = useRef(new Set<THREE.Texture>());
  useFrame(() => {
    for (const t of [maps.map, maps.normalMap, maps.roughnessMap]) {
      if (t && t.image && !uploaded.current.has(t)) {
        uploaded.current.add(t);
        t.needsUpdate = true;
      }
    }
  });

  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.0015} receiveShadow>
      <planeGeometry args={[L, W]} />
      <MeshReflectorMaterial
        resolution={512}
        blur={[420, 140]}
        mixBlur={1}
        mixStrength={0.55}
        mixContrast={1}
        mirror={0}
        depthScale={0.9}
        minDepthThreshold={0.35}
        maxDepthThreshold={1.25}
        color={floor.color}
        roughness={floor.roughness}
        metalness={0}
        map={maps.map ?? undefined}
        normalMap={maps.normalMap ?? undefined}
        normalScale={floor.normalScale}
        roughnessMap={maps.roughnessMap ?? undefined}
      />
    </mesh>
  );
}
