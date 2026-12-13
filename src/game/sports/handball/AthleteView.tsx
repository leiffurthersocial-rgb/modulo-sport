"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CapsuleCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { playerRuntime } from "@/game/player/playerRuntime";
import { Groups } from "@/game/core/physicsGroups";
import { CharacterAvatar, type AvatarPose } from "@/game/characters/CharacterAvatar";
import type { Athlete } from "./handballTypes";
import { NameTag } from "@/game/characters/NameTag";
import { SqueakDetector } from "@/game/core/audio/squeaks";

/** Open cylinder (0…1 high) whose alpha fades from the floor upward. */
const AURA_GEO = (() => {
  const g = new THREE.CylinderGeometry(0.55, 0.62, 1, 24, 1, true);
  g.translate(0, 0.5, 0);
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    col.set([1, 1, 1, Math.pow(1 - y, 1.6)], i * 4);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 4));
  return g;
})();

const FIRE_COLOR = "#ff7a1a";

/** Renders one AI athlete: kinematic capsule collider + animated avatar + team marker. */
export function AthleteView({ athlete, color }: { athlete: Athlete; color: string }) {
  const body = useRef<RapierRigidBody>(null);
  const group = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const aura = useRef<THREE.Mesh>(null);
  const abilityColor = athlete.ability?.def.color ?? "#ffffff";
  const glow = useRef(0);
  const squeak = useMemo(() => new SqueakDetector(18, 0.7), []);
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
    squeak.update(athlete.pos, dt, athlete.pos.y < 0.05, 0.8);
    // Pass-target preview: ring at the feet + bigger, brighter marker.
    glow.current += ((athlete.passPreview ? 1 : 0) - glow.current) * Math.min(1, dt * 14);
    const k = glow.current;
    const t = performance.now();
    if (marker.current) {
      // Fade the head marker out for players right next to the camera (the
      // floor ring still shows a close pass target).
      const near = Math.hypot(athlete.pos.x - playerRuntime.position.x, athlete.pos.z - playerRuntime.position.z);
      const fade = THREE.MathUtils.clamp((near - 2.2) / 2, 0, 1);
      const kk = k * THREE.MathUtils.clamp((near - 1.5) / 3, 0, 1);
      marker.current.position.y = h + 0.35 + kk * 0.1 + Math.sin(t / 300 + athlete.ai.personality.phase) * 0.03;
      marker.current.scale.setScalar(1 + kk * 0.9);
      (marker.current.material as THREE.MeshBasicMaterial).opacity = Math.max(fade, kk);
      marker.current.visible = fade > 0.02 || kk > 0.02;
    }
    if (aura.current) {
      const s = athlete.ability;
      const on = !!s && (s.active || s.armed);
      const fire = athlete.onFire > 0;
      const strength = Math.max(on || fire ? 0.75 + Math.sin(t / (fire ? 60 : 90)) * 0.2 : 0, athlete.abilityFlash);
      const mat = aura.current.material as THREE.MeshBasicMaterial;
      mat.color.set(fire && !on ? FIRE_COLOR : abilityColor);
      aura.current.visible = strength > 0.02;
      (aura.current.material as THREE.MeshBasicMaterial).opacity = strength * 0.55;
      aura.current.scale.set(1 + athlete.abilityFlash * 0.8, h * 1.05, 1 + athlete.abilityFlash * 0.8);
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
        <mesh ref={aura} geometry={AURA_GEO} position-y={0} scale-y={h * 1.05} visible={false} renderOrder={5}>
          <meshBasicMaterial color={abilityColor} vertexColors transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
        <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.02} visible={false} renderOrder={4}>
          <ringGeometry args={[0.48, 0.62, 40]} />
          <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={marker} rotation-x={Math.PI}>
          <coneGeometry args={[0.09, 0.16, 3]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent />
        </mesh>
        <NameTag name={athlete.name} color={color} y={h + 0.66} />
      </group>
    </>
  );
}
