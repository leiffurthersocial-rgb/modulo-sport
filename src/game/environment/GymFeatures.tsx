"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useMatch } from "@/stores/matchStore";
import { useApp } from "@/stores/appStore";
import type { GymFeature } from "./gymBuilder";

/**
 * Wall scoreboard with a live CanvasTexture. Shows the match score and clock
 * while playing, and the game logo in menus. Redraws only when text changes.
 */
export function Scoreboard({ feature }: { feature: GymFeature }) {
  const { canvas, texture } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 280;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { canvas, texture };
  }, []);
  const last = useRef("");

  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(() => {
    const screen = useApp.getState().screen;
    const m = useMatch.getState();
    const inGame = screen === "game" || screen === "results";
    const t = Math.max(0, Math.ceil(m.clock));
    const time = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    const key = inGame ? `${m.score[0]}-${m.score[1]}-${m.timed ? time : "--"}-${m.teamNames.join()}` : "logo";
    if (key === last.current) return;
    last.current = key;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#0b0c0d";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (!inGame) {
      g.fillStyle = "#f2f2ef";
      g.font = "700 72px 'Space Grotesk Variable', system-ui, sans-serif";
      g.fillText("modulo:", canvas.width / 2, 105);
      g.fillStyle = "#c6ff3d";
      g.font = "800 86px 'Space Grotesk Variable', system-ui, sans-serif";
      g.fillText("SPORT", canvas.width / 2, 190);
    } else {
      g.font = "600 34px 'Inter Variable', system-ui, sans-serif";
      g.fillStyle = m.teamColors[0];
      g.fillText(m.teamNames[0].toUpperCase(), 150, 50);
      g.fillStyle = m.teamColors[1];
      g.fillText(m.teamNames[1].toUpperCase(), 490, 50);
      g.fillStyle = "#ffb020";
      g.font = "700 140px 'Space Grotesk Variable', monospace";
      g.fillText(String(m.score[0]), 150, 160);
      g.fillText(String(m.score[1]), 490, 160);
      g.fillStyle = "#f2f2ef";
      g.font = "700 64px 'Space Grotesk Variable', monospace";
      g.fillText(m.timed ? time : "∞", 320, 160);
    }
    texture.needsUpdate = true;
  });

  return (
    <mesh position={feature.position} rotation-y={feature.rotationY}>
      <planeGeometry args={[3.0, 1.3]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

/** Wall clock showing the real local time. */
export function WallClock({ feature }: { feature: GymFeature }) {
  const hour = useRef<THREE.Group>(null);
  const minute = useRef<THREE.Group>(null);
  const second = useRef<THREE.Group>(null);
  useFrame(() => {
    const d = new Date();
    const s = d.getSeconds() + d.getMilliseconds() / 1000;
    const m = d.getMinutes() + s / 60;
    const h = (d.getHours() % 12) + m / 60;
    if (second.current) second.current.rotation.z = -(s / 60) * Math.PI * 2;
    if (minute.current) minute.current.rotation.z = -(m / 60) * Math.PI * 2;
    if (hour.current) hour.current.rotation.z = -(h / 12) * Math.PI * 2;
  });
  return (
    <group position={feature.position} rotation-y={feature.rotationY}>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
        <mesh key={i} position={[Math.sin((i / 12) * Math.PI * 2) * 0.25, Math.cos((i / 12) * Math.PI * 2) * 0.25, 0.002]} rotation-z={-(i / 12) * Math.PI * 2}>
          <planeGeometry args={[0.018, i % 3 === 0 ? 0.06 : 0.03]} />
          <meshBasicMaterial color="#1a1a1a" />
        </mesh>
      ))}
      <group ref={hour} position-z={0.004}>
        <mesh position-y={0.11}>
          <planeGeometry args={[0.025, 0.26]} />
          <meshBasicMaterial color="#111" />
        </mesh>
      </group>
      <group ref={minute} position-z={0.006}>
        <mesh position-y={0.16}>
          <planeGeometry args={[0.016, 0.36]} />
          <meshBasicMaterial color="#111" />
        </mesh>
      </group>
      <group ref={second} position-z={0.008}>
        <mesh position-y={0.17}>
          <planeGeometry args={[0.006, 0.4]} />
          <meshBasicMaterial color="#e2571e" />
        </mesh>
      </group>
    </group>
  );
}
