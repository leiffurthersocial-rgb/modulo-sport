"use client";

import { useEffect, useMemo, useRef } from "react";
import { BallCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { ballLeatherMaps } from "@/game/environment/materials";
import { useDebug } from "@/stores/debugStore";

const LEATHER_SCALE = new THREE.Vector2(0.6, 0.6);
import { Groups } from "@/game/core/physicsGroups";
import type { BallSpec } from "../types";
import type { HandballSim } from "./HandballSim";
import { useFrame } from "@react-three/fiber";
import { HANDBALL_ABILITIES, type FlightSpecial } from "./handballAbilities";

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
  const greybox = useDebug((d) => d.greybox);
  const leather = useMemo(() => ballLeatherMaps(), []);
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
    <>
    <BallTrail sim={sim} radius={spec.radius} />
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
        <meshStandardMaterial map={greybox ? null : texture} color={greybox ? "#b8b8b8" : "#ffffff"} normalMap={greybox ? null : leather.normalMap} normalScale={LEATHER_SCALE} roughnessMap={greybox ? null : leather.roughnessMap} roughness={0.65} key={greybox ? "g" : "t"} />
      </mesh>
    </RigidBody>
    </>
  );
}

// ---------------------------------------------------------------- ability trail
const TRAIL = 22;
const trailColor = (s: FlightSpecial) => (s === "hot" ? "#ffd23f" : HANDBALL_ABILITIES[s].color);

/**
 * Comet trail + glow behind ability throws (Rocket Arm, Banana Curve, …).
 * One instanced draw call; positions are sampled from the simulation.
 */
function BallTrail({ sim, radius }: { sim: HandballSim; radius: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const glow = useRef<THREE.Mesh>(null);
  const points = useMemo(() => Array.from({ length: TRAIL }, () => new THREE.Vector3()), []);
  const state = useRef({ head: 0, count: 0, color: new THREE.Color(), fade: 0, flightId: -1 });
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const geo = useMemo(() => new THREE.SphereGeometry(1, 10, 8), []);
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [],
  );
  const glowMat = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
      glowMat.dispose();
    },
    [geo, mat, glowMat],
  );

  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    const st = state.current;
    const f = sim.ball.flight;
    const active = !!f?.special && !sim.ball.holder;
    if (active && f) {
      if (st.flightId !== f.id) {
        st.flightId = f.id;
        st.count = 0;
        st.color.set(trailColor(f.special!));
        mat.color.copy(st.color);
        glowMat.color.copy(st.color);
      }
      st.fade = 1;
      points[st.head].copy(sim.ball.pos);
      st.head = (st.head + 1) % TRAIL;
      st.count = Math.min(TRAIL, st.count + 1);
    } else {
      st.fade = Math.max(0, st.fade - dt * 3);
    }
    if (glow.current) {
      glow.current.position.copy(sim.ball.pos);
      glow.current.visible = st.fade > 0.01 && active;
      glowMat.opacity = 0.22 * st.fade;
    }
    mat.opacity = 0.75 * st.fade;
    m.visible = st.fade > 0.01 && st.count > 1;
    for (let i = 0; i < TRAIL; i++) {
      if (i >= st.count) {
        dummy.scale.setScalar(0);
      } else {
        const idx = (st.head - 1 - i + TRAIL * 2) % TRAIL;
        dummy.position.copy(points[idx]);
        dummy.scale.setScalar(radius * 0.95 * (1 - i / TRAIL));
      }
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={mesh} args={[geo, mat, TRAIL]} frustumCulled={false} visible={false} />
      <mesh ref={glow} geometry={geo} material={glowMat} scale={radius * 1.7} visible={false} />
    </>
  );
}
