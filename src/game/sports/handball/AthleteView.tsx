"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CapsuleCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { Groups } from "@/game/core/physicsGroups";
import { CharacterAvatar, type AvatarPose } from "@/game/characters/CharacterAvatar";
import type { Athlete } from "./handballTypes";

/** Renders one AI athlete: kinematic capsule collider + animated avatar + team marker. */
export function AthleteView({ athlete, color }: { athlete: Athlete; color: string }) {
  const body = useRef<RapierRigidBody>(null);
  const group = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const glow = useRef(0);
  const pose = useRef<AvatarPose>(athlete.pose);
  const h = athlete.character.appearance.height;
  const half = Math.max(0.4, (h - 0.6) / 2);

  useEffect(() => {
    athlete.body = body.current;
    return () => {
      athlete.body = null;
    };
  }, [athlete]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.copy(athlete.pos);
    g.rotation.y = athlete.yaw;
    // Pass-target preview: ring at the feet + bigger, brighter marker.
    glow.current += ((athlete.passPreview ? 1 : 0) - glow.current) * Math.min(1, dt * 14);
    const k = glow.current;
    const t = performance.now();
    if (marker.current) {
      marker.current.position.y = h + 0.35 + k * 0.1 + Math.sin(t / 300 + athlete.ai.personality.phase) * 0.03;
      marker.current.scale.setScalar(1 + k * 0.9);
    }
    if (ring.current) {
      ring.current.visible = k > 0.02;
      ring.current.scale.setScalar(0.85 + k * 0.15 + Math.sin(t / 140) * 0.04 * k);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = k * 0.9;
    }
  }, -24);

  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={athlete.pos.toArray()} userData={{ kind: "athlete" }}>
        <CapsuleCollider args={[half, 0.3]} position={[0, half + 0.3, 0]} collisionGroups={Groups.ai} restitution={0.3} />
      </RigidBody>
      <group ref={group}>
        <CharacterAvatar character={athlete.character} pose={pose} bib={athlete.role === "keeper" ? "#2a2d31" : color} />
        <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.02} visible={false} renderOrder={4}>
          <ringGeometry args={[0.48, 0.62, 40]} />
          <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={marker} rotation-x={Math.PI}>
          <coneGeometry args={[0.09, 0.16, 3]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}
