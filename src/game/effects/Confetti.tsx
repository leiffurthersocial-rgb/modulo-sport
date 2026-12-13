"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { AbilityFx } from "./abilityFx";
import { useSettings } from "@/stores/settingsStore";

const MAX = 320;
const LIFE = 3.2;

/**
 * Pooled confetti: one InstancedMesh of small paper quads with gravity, air
 * drag, flutter and spin. Single draw call, so it is cheap on iPad.
 */
export function Confetti() {
  const reduced = useSettings((s) => s.reducedMotion);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const sim = useMemo(
    () => ({
      pos: new Float32Array(MAX * 3),
      vel: new Float32Array(MAX * 3),
      rot: new Float32Array(MAX * 3),
      spin: new Float32Array(MAX * 3),
      age: new Float32Array(MAX).fill(LIFE),
      next: 0,
    }),
    [],
  );
  const geo = useMemo(() => new THREE.PlaneGeometry(0.07, 0.11), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );

  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), c: new THREE.Color() }), []);

  useFrame((_, rawDt) => {
    const im = mesh.current;
    if (!im) return;
    const dt = Math.min(rawDt, 0.05);
    // Spawn queued bursts.
    for (const ev of AbilityFx.confettiQueue.splice(0)) {
      const n = Math.min(reduced ? Math.round(ev.count * 0.35) : ev.count, MAX);
      for (let k = 0; k < n; k++) {
        const i = sim.next;
        sim.next = (sim.next + 1) % MAX;
        const j = i * 3;
        sim.pos[j] = ev.x + (Math.random() - 0.5) * 0.6;
        sim.pos[j + 1] = ev.y + Math.random() * 0.4;
        sim.pos[j + 2] = ev.z + (Math.random() - 0.5) * 0.6;
        const a = Math.random() * Math.PI * 2;
        const spread = 2 + Math.random() * 4;
        const bx = ev.dir ? ev.dir.x * (3 + Math.random() * 5) : 0;
        const bz = ev.dir ? ev.dir.z * (3 + Math.random() * 5) : 0;
        sim.vel[j] = Math.cos(a) * spread + bx;
        sim.vel[j + 1] = 5 + Math.random() * 6;
        sim.vel[j + 2] = Math.sin(a) * spread + bz;
        sim.rot[j] = Math.random() * 6;
        sim.rot[j + 1] = Math.random() * 6;
        sim.rot[j + 2] = Math.random() * 6;
        sim.spin[j] = (Math.random() - 0.5) * 14;
        sim.spin[j + 1] = (Math.random() - 0.5) * 14;
        sim.spin[j + 2] = (Math.random() - 0.5) * 14;
        sim.age[i] = 0;
        im.setColorAt(i, tmp.c.set(ev.colors[k % ev.colors.length]));
      }
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    let live = 0;
    for (let i = 0; i < MAX; i++) {
      const j = i * 3;
      if (sim.age[i] >= LIFE) {
        tmp.m.makeScale(0, 0, 0);
        im.setMatrixAt(i, tmp.m);
        continue;
      }
      live++;
      sim.age[i] += dt;
      // Paper: strong drag, gentle terminal velocity, sideways flutter.
      const drag = Math.exp(-2.2 * dt);
      sim.vel[j] *= drag;
      sim.vel[j + 2] *= drag;
      sim.vel[j + 1] = Math.max(sim.vel[j + 1] * Math.exp(-1.2 * dt) - 9.81 * dt, -1.6);
      const flutter = Math.sin(sim.age[i] * 9 + i) * 0.6;
      sim.pos[j] += (sim.vel[j] + flutter) * dt;
      sim.pos[j + 1] = Math.max(0.01, sim.pos[j + 1] + sim.vel[j + 1] * dt);
      sim.pos[j + 2] += (sim.vel[j + 2] - flutter * 0.5) * dt;
      const grounded = sim.pos[j + 1] <= 0.011;
      if (!grounded) {
        sim.rot[j] += sim.spin[j] * dt;
        sim.rot[j + 1] += sim.spin[j + 1] * dt;
        sim.rot[j + 2] += sim.spin[j + 2] * dt;
      } else {
        sim.rot[j] = -Math.PI / 2;
        sim.vel[j] = sim.vel[j + 2] = 0;
      }
      const fade = Math.min(1, (LIFE - sim.age[i]) / 0.5);
      tmp.p.set(sim.pos[j], sim.pos[j + 1], sim.pos[j + 2]);
      tmp.q.setFromEuler(tmp.e.set(sim.rot[j], sim.rot[j + 1], sim.rot[j + 2]));
      tmp.s.setScalar(fade);
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      im.setMatrixAt(i, tmp.m);
    }
    im.visible = live > 0;
    im.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geo, mat, MAX]} frustumCulled={false} visible={false} />;
}
