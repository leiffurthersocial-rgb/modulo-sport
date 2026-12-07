"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useApp } from "@/stores/appStore";
import { CharacterRegistry } from "./CharacterRegistry";
import { CharacterAvatar, createPose, type AvatarPose } from "./CharacterAvatar";

/**
 * 3D preview used by the character select screen: the selected character
 * stands on a turntable in the middle of the hall.
 */
export function CharacterShowcase() {
  const id = useApp((s) => s.selectedCharacterId);
  const character = CharacterRegistry.get(id);
  const pose = useRef<AvatarPose>(createPose());
  const turn = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const lastId = useRef(id);

  useFrame((_, dt) => {
    const p = pose.current;
    p.actionTime += dt;
    if (lastId.current !== id) {
      lastId.current = id;
      p.action = "celebrate";
      p.actionTime = 0;
    }
    if (p.action === "celebrate" && p.actionTime > 1.1) {
      p.action = "idle";
      p.actionTime = 0;
    }
    if (turn.current) {
      // Debug hook (?debug): window.__showcaseYaw pins the turntable for screenshots.
      const pinned = (window as unknown as { __showcaseYaw?: number }).__showcaseYaw;
      if (typeof pinned === "number") turn.current.rotation.y = pinned;
      else turn.current.rotation.y += dt * 0.35;
    }
    if (ring.current) (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(performance.now() / 500) * 0.15;
  });

  return (
    <group position={[0, 0, 0]}>
      <group ref={turn} rotation-y={Math.PI}>
        <CharacterAvatar key={character.id} character={character} pose={pose} />
      </group>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.012}>
        <ringGeometry args={[0.55, 0.6, 64]} />
        <meshBasicMaterial color="#c6ff3d" transparent opacity={0.6} toneMapped={false} />
      </mesh>
      <pointLight position={[1.2, 2.4, 2]} intensity={6} distance={6} color="#ffffff" />
      <pointLight position={[-1.5, 1.6, -1.5]} intensity={4} distance={5} color="#c6ff3d" />
    </group>
  );
}
