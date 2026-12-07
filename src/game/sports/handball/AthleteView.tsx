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
  const pose = useRef<AvatarPose>(athlete.pose);
  const h = athlete.character.appearance.height;
  const half = Math.max(0.4, (h - 0.6) / 2);

  useEffect(() => {
    athlete.body = body.current;
    return () => {
      athlete.body = null;
    };
  }, [athlete]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.position.copy(athlete.pos);
    g.rotation.y = athlete.yaw;
    if (marker.current) marker.current.position.y = h + 0.35 + Math.sin(performance.now() / 300 + athlete.ai.personality.phase) * 0.03;
  }, -24);

  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={athlete.pos.toArray()} userData={{ kind: "athlete" }}>
        <CapsuleCollider args={[half, 0.3]} position={[0, half + 0.3, 0]} collisionGroups={Groups.ai} restitution={0.3} />
      </RigidBody>
      <group ref={group}>
        <CharacterAvatar character={athlete.character} pose={pose} bib={athlete.role === "keeper" ? "#2a2d31" : color} />
        <mesh ref={marker} rotation-x={Math.PI}>
          <coneGeometry args={[0.09, 0.16, 3]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}
