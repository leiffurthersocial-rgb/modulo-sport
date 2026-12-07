"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { SportRegistry } from "@/game/sports/registry/sportRegistry";
import type { GymConfig } from "./gymTypes";
import { buildMarkingGeometry } from "./courtMarkings";

/** Renders every painted court layer listed in the gym config. */
export function CourtMarkings({ gym, highlight }: { gym: GymConfig; highlight?: string }) {
  const layers = useMemo(() => {
    const hall = gym.dimensions;
    return gym.markings
      .filter((m) => m.visible)
      .map((m) => {
        const sport = SportRegistry.get(m.sportId);
        if (!sport) return null;
        const geometry = buildMarkingGeometry(sport.court(hall), m.lineWidth);
        const dim = !!highlight && highlight !== m.sportId;
        const material = new THREE.MeshStandardMaterial({
          color: m.color,
          roughness: 0.45,
          side: THREE.DoubleSide,
          transparent: dim,
          opacity: dim ? 0.55 : 1,
          polygonOffset: true,
          polygonOffsetFactor: -1 - m.order,
          polygonOffsetUnits: -1 - m.order,
        });
        const out = [{ key: m.sportId, geometry, material, y: 0.002 + m.order * 0.0006 }];
        if (m.fill && !dim) {
          const court = sport.court(hall);
          const fillGeo = new THREE.PlaneGeometry(court.length, court.width);
          fillGeo.rotateX(-Math.PI / 2);
          const fillMat = new THREE.MeshStandardMaterial({
            color: m.fill.color,
            roughness: 0.5,
            transparent: true,
            opacity: dim ? m.fill.opacity * 0.5 : m.fill.opacity,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -0.5,
            polygonOffsetUnits: -0.5,
          });
          out.unshift({ key: `${m.sportId}-fill`, geometry: fillGeo, material: fillMat, y: 0.0008 });
        }
        return out;
      })
      .flat()
      .filter(Boolean) as Array<{ key: string; geometry: THREE.BufferGeometry; material: THREE.Material; y: number }>;
  }, [gym, highlight]);

  useEffect(
    () => () =>
      layers.forEach((l) => {
        l.geometry.dispose();
        l.material.dispose();
      }),
    [layers],
  );

  return (
    <group>
      {layers.map((l) => (
        <mesh key={l.key} geometry={l.geometry} material={l.material} position-y={l.y} receiveShadow />
      ))}
    </group>
  );
}
