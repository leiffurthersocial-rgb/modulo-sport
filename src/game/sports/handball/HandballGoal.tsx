"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { Groups } from "@/game/core/physicsGroups";
import type { HandballGoalSpec } from "./handballRules";
import type { GoalPlacement, SimEvent } from "./handballTypes";
import type { HandballSim } from "./HandballSim";

/** Grid of line segments in a local plane (x across, y up). */
function gridLines(w: number, h: number, nx: number, ny: number) {
  const pts: number[] = [];
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j < ny; j++) {
      const x = -w / 2 + (i * w) / nx;
      pts.push(x, (j * h) / ny, 0, x, ((j + 1) * h) / ny, 0);
    }
  }
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i < nx; i++) {
      const y = (j * h) / ny;
      pts.push(-w / 2 + (i * w) / nx, y, 0, -w / 2 + ((i + 1) * w) / nx, y, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

const postWhite = new THREE.MeshStandardMaterial({ color: "#f4f4f2", roughness: 0.35, metalness: 0.2 });
const postRed = new THREE.MeshStandardMaterial({ color: "#d9352b", roughness: 0.35, metalness: 0.2 });
const frameGrey = new THREE.MeshStandardMaterial({ color: "#8d949a", roughness: 0.4, metalness: 0.6 });
const netMat = new THREE.LineBasicMaterial({ color: "#f2f2ee", transparent: true, opacity: 0.75 });

/**
 * Small school handball goal: striped frame, rope net that bulges when the
 * ball hits it, and colliders for posts (bouncy, "post" sound) and net (soft).
 */
export function HandballGoal({ goal, spec, sim }: { goal: GoalPlacement; spec: HandballGoalSpec; sim: HandballSim }) {
  const { width: W, height: H, depth: D, postSize: P } = spec;
  const dir = goal.dir;
  const back = useMemo(() => gridLines(W, H, 16, 11), [W, H]);
  const basePositions = useMemo(() => (back.attributes.position.array as Float32Array).slice(), [back]);
  const top = useMemo(() => gridLines(W, D, 16, 6), [W, D]);
  const side = useMemo(() => gridLines(D, H, 6, 11), [D, H]);
  const impact = useRef({ z: 0, y: 0, strength: 0, t: 10 });

  useEffect(() => {
    const off = sim.on((e: SimEvent) => {
      if (e.type === "net" && e.goalTeam === goal.team) {
        impact.current = { z: e.point.z, y: e.point.y, strength: Math.min(0.35, e.velocity.length() * 0.022), t: 0 };
      }
    });
    return () => void off();
  }, [sim, goal.team]);

  useEffect(
    () => () => {
      back.dispose();
      top.dispose();
      side.dispose();
    },
    [back, top, side],
  );

  // Net bulge: damped spring around the impact point.
  useFrame((_, dt) => {
    const im = impact.current;
    if (im.t > 2.5) return;
    im.t += dt;
    const pos = back.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const amp = im.strength * Math.exp(-im.t * 3.2) * Math.cos(im.t * 16);
    // Local x of the back plane maps to world z (see rotation below).
    for (let i = 0; i < arr.length; i += 3) {
      const lx = basePositions[i];
      const ly = basePositions[i + 1];
      const worldZ = dir > 0 ? -lx : lx;
      const d2 = (worldZ - im.z) ** 2 + (ly - im.y) ** 2;
      arr[i + 2] = amp * Math.exp(-d2 / 0.35);
    }
    pos.needsUpdate = true;
  });

  const lineX = goal.x;
  const backX = lineX + dir * D;
  const stripes = 6;
  const rotY = dir > 0 ? -Math.PI / 2 : Math.PI / 2;

  return (
    <group>
      {/* Posts with red/white stripes */}
      {[-1, 1].map((s) =>
        Array.from({ length: stripes }, (_, i) => (
          <mesh
            key={`${s}-${i}`}
            position={[lineX + (dir * P) / 2, (H / stripes) * (i + 0.5), s * (W / 2 + P / 2)]}
            material={i % 2 === 0 ? postRed : postWhite}
            castShadow
          >
            <boxGeometry args={[P, H / stripes, P]} />
          </mesh>
        )),
      )}
      {Array.from({ length: stripes + 2 }, (_, i) => (
        <mesh
          key={`bar-${i}`}
          position={[lineX + (dir * P) / 2, H + P / 2, -W / 2 - P + ((W + 2 * P) / (stripes + 2)) * (i + 0.5)]}
          material={i % 2 === 0 ? postRed : postWhite}
          castShadow
        >
          <boxGeometry args={[P, P, (W + 2 * P) / (stripes + 2)]} />
        </mesh>
      ))}
      {/* Back frame */}
      <mesh position={[backX, 0.02, 0]} material={frameGrey}>
        <boxGeometry args={[0.04, 0.04, W]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[lineX + (dir * D) / 2, 0.02, s * (W / 2)]} material={frameGrey}>
          <boxGeometry args={[D, 0.04, 0.04]} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`d${s}`} position={[lineX + (dir * D) / 2, H / 2, s * (W / 2)]} rotation={[0, 0, dir * Math.atan2(H, D)]} material={frameGrey}>
          <boxGeometry args={[Math.hypot(D, H), 0.03, 0.03]} />
        </mesh>
      ))}
      {/* Net */}
      <lineSegments geometry={back} material={netMat} position={[backX, 0, 0]} rotation-y={rotY} />
      <lineSegments geometry={top} material={netMat} position={[lineX + (dir * D) / 2, H, 0]} rotation={[-Math.PI / 2, 0, rotY]} />
      {[-1, 1].map((s) => (
        <lineSegments key={s} geometry={side} material={netMat} position={[lineX + (dir * D) / 2, 0, s * (W / 2)]} />
      ))}

      {/* Colliders */}
      <RigidBody type="fixed" colliders={false} userData={{ kind: "post" }} restitution={0.75} friction={0.3}>
        {[-1, 1].map((s) => (
          <CuboidCollider key={s} args={[P / 2, H / 2 + P / 2, P / 2]} position={[lineX + (dir * P) / 2, (H + P) / 2, s * (W / 2 + P / 2)]} collisionGroups={Groups.goalFrame} />
        ))}
        <CuboidCollider args={[P / 2, P / 2, W / 2 + P]} position={[lineX + (dir * P) / 2, H + P / 2, 0]} collisionGroups={Groups.goalFrame} />
      </RigidBody>
      <RigidBody type="fixed" colliders={false} userData={{ kind: "net" }} restitution={0.05} friction={1}>
        <CuboidCollider args={[0.05, H / 2, W / 2]} position={[backX + dir * 0.05, H / 2, 0]} collisionGroups={Groups.goalNet} />
        <CuboidCollider args={[D / 2, 0.05, W / 2]} position={[lineX + (dir * D) / 2, H + 0.05, 0]} collisionGroups={Groups.goalNet} />
        {[-1, 1].map((s) => (
          <CuboidCollider key={s} args={[D / 2, H / 2, 0.05]} position={[lineX + (dir * D) / 2, H / 2, s * (W / 2 + 0.05)]} collisionGroups={Groups.goalNet} />
        ))}
      </RigidBody>
    </group>
  );
}
