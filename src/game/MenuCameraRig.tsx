"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useApp } from "@/stores/appStore";
import { useSettings } from "@/stores/settingsStore";
import { defaultGym } from "@/data/environment/gym.default";

/**
 * Slow cinematic camera drifting through the hall behind the menus.
 * Each menu screen has its own framing; the camera eases between them.
 */
const SHOTS: Record<string, { pos: [number, number, number]; look: [number, number, number]; orbit: number }> = {
  menu: { pos: [9, 3.2, 6.5], look: [-2, 1.4, -1], orbit: 1 },
  play: { pos: [-6, 2.2, 5], look: [-12, 1.0, 0], orbit: 0.4 },
  sports: { pos: [0, 9.5, 10], look: [0, 0, 0], orbit: 0.3 },
  characters: { pos: [0, 1.55, 3.2], look: [0, 1.05, 0], orbit: 0 },
  settings: { pos: [10, 4.5, -5], look: [0, 2, 2], orbit: 0.6 },
  credits: { pos: [-10, 5.5, -5], look: [2, 3, 3], orbit: 0.6 },
};

export function MenuCameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const t = useRef(0);
  const look = useRef(new THREE.Vector3(0, 1.5, 0));
  const target = useRef(new THREE.Vector3());
  const lookTarget = useRef(new THREE.Vector3());
  const halfL = defaultGym.dimensions.length / 2 - 1;
  const halfW = defaultGym.dimensions.width / 2 - 1;

  useFrame((_, delta) => {
    const screen = useApp.getState().screen;
    const reduced = useSettings.getState().reducedMotion;
    const shot = SHOTS[screen] ?? SHOTS.menu;
    t.current += delta * (reduced ? 0.02 : 0.06) * shot.orbit;
    const a = t.current;
    target.current.set(
      THREE.MathUtils.clamp(shot.pos[0] + Math.sin(a) * 2.5 * shot.orbit, -halfL, halfL),
      shot.pos[1] + Math.sin(a * 0.7) * 0.25 * shot.orbit,
      THREE.MathUtils.clamp(shot.pos[2] + Math.cos(a * 0.8) * 1.5 * shot.orbit, -halfW, halfW),
    );
    lookTarget.current.set(...shot.look);
    const k = 1 - Math.exp(-delta * 1.6);
    camera.position.lerp(target.current, k);
    look.current.lerp(lookTarget.current, k);
    camera.lookAt(look.current);
    const fov = screen === "characters" ? 40 : 60;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, fov, k);
      camera.updateProjectionMatrix();
    }
  });
  return null;
}
