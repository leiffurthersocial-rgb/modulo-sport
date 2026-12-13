"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";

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
  if (level === 0) return null;
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {level >= 2 ? <N8AO halfRes aoRadius={0.9} intensity={1.6} distanceFalloff={0.6} quality="performance" /> : <></>}
      <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.9} luminanceSmoothing={0.25} radius={0.75} />
      <HueSaturation saturation={0.12} />
      <BrightnessContrast contrast={0.12} brightness={-0.01} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.3} darkness={0.55} />
      <SMAA />
    </EffectComposer>
  );
}
