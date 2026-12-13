"use client";

import { useEffect, useMemo, useRef } from "react";
import { BallCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useDebug } from "@/stores/debugStore";
import { panelBallGeometry } from "../ballGeometry";
import { Groups } from "@/game/core/physicsGroups";
import type { BallSpec } from "../types";
import type { HandballSim } from "./HandballSim";
import { useFrame } from "@react-three/fiber";
import { HANDBALL_ABILITIES, type FlightSpecial } from "./handballAbilities";

const _w = new THREE.Color();
const _l = new THREE.Color();
const _d = new THREE.Color("#1f2227");
const ss = THREE.MathUtils.smoothstep;

/**
 * 32-panel handball with a wavy accent band (outlined in charcoal) running
 * across the panels, so spin is easy to read.
 */
function handballGeometry(radius: number, colors: [string, string]) {
  _w.set(colors[0]);
  _l.set(colors[1]);
  return panelBallGeometry(radius, (p, _kind, _centre, out) => {
    const f = Math.abs(p.y + 0.24 * Math.sin(3 * Math.atan2(p.z, p.x)));
    const g = Math.abs(p.x * 0.8 + p.z * 0.6 + 0.18 * Math.sin(4 * Math.atan2(p.y, p.z)));
    out.copy(_w);
    out.lerp(_l, 1 - ss(f, 0.255, 0.275));
    out.lerp(_d, ss(f, 0.255, 0.27) * (1 - ss(f, 0.3, 0.315)));
    out.lerp(_d, (1 - ss(g, 0.035, 0.05)) * ss(f, 0.31, 0.33));
  });
}

const GOLD = "#ffc83a";

export function HandballBall({ sim, spec }: { sim: HandballSim; spec: BallSpec }) {
  const greybox = useDebug((d) => d.greybox);
  const body = useRef<RapierRigidBody>(null);
  const geometry = useMemo(() => handballGeometry(spec.radius, spec.colors), [spec.radius, spec.colors]);
  const lastSound = useRef(0);
  const ballMat = useRef<THREE.MeshStandardMaterial>(null);
  // Golden Ball: gilded, glowing ball while the next goal counts double.
  useFrame(() => {
    const m = ballMat.current;
    if (!m || greybox) return;
    if (sim.goldenBall) {
      m.color.set(GOLD);
      m.emissive.set(GOLD);
      m.emissiveIntensity = 0.35 + Math.sin(performance.now() / 120) * 0.15;
      m.metalness = 0.6;
      m.roughness = 0.3;
    } else if (m.metalness !== 0) {
      m.color.set("#ffffff");
      m.emissiveIntensity = 0;
      m.metalness = 0;
      m.roughness = 0.55;
    }
  });

  useEffect(() => {
    sim.setBallBody(body.current);
    return () => {
      sim.setBallBody(null);
      geometry.dispose();
    };
  }, [sim, geometry]);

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
      <mesh castShadow geometry={geometry}>
        <meshStandardMaterial ref={ballMat} vertexColors={!greybox} color={greybox ? "#b8b8b8" : "#ffffff"} roughness={0.55} key={greybox ? "g" : "t"} />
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
