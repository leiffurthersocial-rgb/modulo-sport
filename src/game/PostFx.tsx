"use client";

import { useEffect, useMemo, useRef } from "react";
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
export function PostFx({ level }: { level: 0 | 1 | 2 }) {
  const gl = useThree((s) => s.gl);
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
