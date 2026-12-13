"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Bloom, BrightnessContrast, ChromaticAberration, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { type ChromaticAberrationEffect, ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import { CameraEffects } from "@/game/core/CameraEffects";

/**
 * Cinematic finish, scaled to the quality preset:
 *  1 (medium / iPad): bloom on bright highlights and ability effects, a gentle
 *    colour grade, vignette and SMAA.
 *  2 (high): adds half-resolution ambient occlusion for contact shadows.
 * Tone mapping moves into the composer so bloom works on HDR values.
 */
export function PostFx({ level: wanted }: { level: 0 | 1 | 2 }) {
  const gl = useThree((s) => s.gl);
  const level = useFrameRateGuard(wanted);
  useEffect(() => {
    if (level === 0) return;
    const prev = gl.toneMapping;
    gl.toneMapping = THREE.NoToneMapping;
    return () => {
      gl.toneMapping = prev;
    };
  }, [gl, level]);
  const ca = useRef<ChromaticAberrationEffect>(null);
  const caOffset = useMemo(() => new THREE.Vector2(0, 0), []);
  useFrame(() => {
    // Lens punch on big hits; zero (no visible cost) the rest of the time.
    const k = CameraEffects.punchAmount * 0.006;
    caOffset.set(k, k * 0.6);
    if (ca.current) ca.current.offset = caOffset;
  });
  if (level === 0) return null;
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {level >= 2 ? <N8AO halfRes aoRadius={0.9} intensity={1.6} distanceFalloff={0.6} quality="performance" /> : <></>}
      <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.9} luminanceSmoothing={0.25} radius={0.75} />
      <HueSaturation saturation={0.12} />
      <BrightnessContrast contrast={0.12} brightness={-0.01} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <ChromaticAberration ref={ca} offset={caOffset} radialModulation modulationOffset={0.25} />
      <Vignette offset={0.3} darkness={0.55} />
      <SMAA />
    </EffectComposer>
  );
}

/**
 * iPad safety net: if the frame rate stays under ~40 fps for two 2-second
 * windows in a row, step post-processing down one level (high → medium →
 * off). It never steps back up during the session, so it cannot flip-flop.
 * Disabled with ?debug so automated captures keep the full look.
 */
function useFrameRateGuard(wanted: 0 | 1 | 2): 0 | 1 | 2 {
  const [drop, setDrop] = useState(0);
  const acc = useRef({ frames: 0, time: 0, bad: 0 });
  const enabled = useMemo(() => typeof window !== "undefined" && !new URLSearchParams(window.location.search).has("debug"), []);
  useFrame((_, dt) => {
    if (!enabled || wanted - drop <= 0 || document.hidden) return;
    const a = acc.current;
    if (dt > 0.25) return; // tab switch / hitch: not representative
    a.frames++;
    a.time += dt;
    if (a.time < 2) return;
    const fps = a.frames / a.time;
    a.frames = 0;
    a.time = 0;
    a.bad = fps < 40 ? a.bad + 1 : 0;
    if (a.bad >= 2) {
      a.bad = 0;
      setDrop((d) => d + 1);
    }
  });
  return Math.max(0, wanted - drop) as 0 | 1 | 2;
}
