"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { AbilityFx } from "./abilityFx";
import { Confetti } from "./Confetti";
import { useSettings } from "@/stores/settingsStore";

const POOL = 8;
const RING_LIFE = 0.7;
const PILLAR_LIFE = 0.55;

/**
 * In-world ability bursts: a bright shockwave ring racing across the floor and,
 * for activations / big hits, a column of light. Additive, unlit, pooled.
 */
export function AbilityBursts() {
  const reduced = useSettings((s) => s.reducedMotion);
  const rings = useRef<Array<THREE.Mesh | null>>([]);
  const inner = useRef<Array<THREE.Mesh | null>>([]);
  const pillars = useRef<Array<THREE.Mesh | null>>([]);
  const geo = useMemo(
    () => ({
      ring: new THREE.RingGeometry(0.86, 1, 64),
      disc: new THREE.CircleGeometry(1, 48),
      pillar: new THREE.CylinderGeometry(1, 1, 1, 32, 1, true),
    }),
    [],
  );
  const mats = useMemo(
    () =>
      Array.from({ length: POOL }, () => ({
        ring: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
        disc: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
        pillar: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
      })),
    [],
  );
  useEffect(
    () => () => {
      geo.ring.dispose();
      geo.disc.dispose();
      geo.pillar.dispose();
      for (const m of mats) Object.values(m).forEach((x) => x.dispose());
      AbilityFx.reset();
    },
    [geo, mats],
  );

  useFrame(() => {
    const now = performance.now() / 1000;
    const list = AbilityFx.bursts.slice(-POOL);
    for (let i = 0; i < POOL; i++) {
      const r = rings.current[i];
      const d = inner.current[i];
      const p = pillars.current[i];
      if (!r || !d || !p) continue;
      const b = list[i];
      const age = b ? now - b.born : Infinity;
      const ringOn = age < RING_LIFE;
      r.visible = d.visible = ringOn;
      if (ringOn && b) {
        const k = age / RING_LIFE;
        const ease = 1 - Math.pow(1 - k, 3);
        const rad = (0.4 + ease * 3.6) * b.size * (reduced ? 0.7 : 1);
        r.position.set(b.x, 0.03, b.z);
        d.position.set(b.x, 0.025, b.z);
        r.scale.setScalar(rad);
        d.scale.setScalar(rad * 0.95);
        mats[i].ring.color.set(b.color);
        mats[i].disc.color.set(b.color);
        mats[i].ring.opacity = (1 - k) * 0.95;
        mats[i].disc.opacity = (1 - k) * (1 - k) * 0.25;
      }
      const pillarOn = !!b && b.pillar && age < PILLAR_LIFE && !reduced;
      p.visible = pillarOn;
      if (pillarOn && b) {
        const k = age / PILLAR_LIFE;
        const w = (0.55 + k * 0.5) * b.size * (1 - k * 0.6);
        const hgt = 7 * (0.4 + Math.min(1, k * 4) * 0.6);
        p.position.set(b.x, hgt / 2, b.z);
        p.scale.set(w, hgt, w);
        mats[i].pillar.color.set(b.color);
        mats[i].pillar.opacity = (1 - k) * 0.45;
      }
    }
  });

  return (
    <group>
      <Confetti />
      {mats.map((m, i) => (
        <group key={i}>
          <mesh ref={(el) => void (rings.current[i] = el)} geometry={geo.ring} material={m.ring} rotation-x={-Math.PI / 2} visible={false} renderOrder={5} frustumCulled={false} />
          <mesh ref={(el) => void (inner.current[i] = el)} geometry={geo.disc} material={m.disc} rotation-x={-Math.PI / 2} visible={false} renderOrder={4} frustumCulled={false} />
          <mesh ref={(el) => void (pillars.current[i] = el)} geometry={geo.pillar} material={m.pillar} visible={false} renderOrder={5} frustumCulled={false} />
        </group>
      ))}
    </group>
  );
}
