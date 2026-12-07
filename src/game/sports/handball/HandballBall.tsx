"use client";

import { useEffect, useMemo, useRef } from "react";
import { BallCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { Groups } from "@/game/core/physicsGroups";
import type { BallSpec } from "../types";
import type { HandballSim } from "./HandballSim";

/** Panel-pattern texture so spin is visible. */
function ballTexture(colors: [string, string]) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = colors[1];
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    const x = (i * 256) / 6;
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 30, 40, x - 10, 90, x + 22, 128);
    g.lineTo(x + 36, 128);
    g.bezierCurveTo(x + 4, 90, x + 44, 40, x + 14, 0);
    g.fill();
  }
  g.fillStyle = "#1b1d20";
  g.fillRect(0, 60, 256, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function HandballBall({ sim, spec }: { sim: HandballSim; spec: BallSpec }) {
  const body = useRef<RapierRigidBody>(null);
  const texture = useMemo(() => ballTexture(spec.colors), [spec.colors]);
  const lastSound = useRef(0);

  useEffect(() => {
    sim.setBallBody(body.current);
    return () => {
      sim.setBallBody(null);
      texture.dispose();
    };
  }, [sim, texture]);

  return (
    <RigidBody
      ref={body}
      type="dynamic"
      colliders={false}
      position={[0, 1, 0]}
      ccd
      linearDamping={spec.linearDamping}
      angularDamping={spec.angularDamping}
      userData={{ kind: "ball" }}
      onCollisionEnter={(e) => {
        const now = performance.now();
        if (now - lastSound.current < 40) return;
        lastSound.current = now;
        const kind = (e.other.rigidBody?.userData as { kind?: string } | undefined)?.kind ?? "floor";
        const intensity = Math.min(1, sim.ball.vel.length() / 14);
        if (intensity < 0.06) return;
        sim.onBallCollision(kind, intensity);
      }}
    >
      <BallCollider
        args={[spec.radius]}
        mass={spec.mass}
        restitution={spec.restitution}
        friction={spec.friction}
        collisionGroups={Groups.ball}
      />
      <mesh castShadow>
        <sphereGeometry args={[spec.radius, 28, 18]} />
        <meshStandardMaterial map={texture} roughness={0.55} />
      </mesh>
    </RigidBody>
  );
}
