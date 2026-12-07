"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { CameraEffects } from "@/game/core/CameraEffects";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { CharacterDefinition } from "./characterTypes";

/**
 * Avatar for any character. Without a custom model it renders a neutral,
 * stylised greybox mannequin (deliberately NOT a likeness of anyone) with the
 * character's configured colours; with `model.url` it loads the GLB and maps
 * its animation clips. Both are driven by the same `AvatarPose` object.
 */
export type AvatarAction = "idle" | "run" | "throw" | "catch" | "celebrate" | "keeper" | "jump" | "stagger";

export interface AvatarPose {
  speed: number; // m/s
  action: AvatarAction;
  /** Seconds since the action started. */
  actionTime: number;
  /** Optional coloured bib (team colour) over the shirt. */
  bib?: string;
  /** Keeper lateral dive amount -1 … 1. */
  lean: number;
}

export const createPose = (): AvatarPose => ({ speed: 0, action: "idle", actionTime: 0, lean: 0 });

interface AvatarProps {
  character: CharacterDefinition;
  pose: React.RefObject<AvatarPose>;
  bib?: string;
  castShadow?: boolean;
}

export function CharacterAvatar(props: AvatarProps) {
  if (props.character.model?.url) {
    return (
      <Suspense fallback={<Mannequin {...props} />}>
        <GLBAvatar {...props} />
      </Suspense>
    );
  }
  return <Mannequin {...props} />;
}

// ---------------------------------------------------------------- materials
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, roughness = 0.6) {
  const key = `${color}|${roughness}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness });
    matCache.set(key, m);
  }
  return m;
}

const SKIN = "#bdb8b1";
const SHOE = "#202225";

// Shared unit geometries (scaled per part)
const capsule = new THREE.CapsuleGeometry(1, 1, 4, 10);
const sphere = new THREE.SphereGeometry(1, 16, 12);
const box = new THREE.BoxGeometry(1, 1, 1);

function Mannequin({ character, pose, bib, castShadow = true }: AvatarProps) {
  const a = character.appearance;
  const s = a.height / 1.75;
  const w = a.build === "slim" ? 0.9 : a.build === "broad" ? 1.15 : 1;
  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const legs = useRef<Array<THREE.Group | null>>([]);
  const knees = useRef<Array<THREE.Group | null>>([]);
  const arms = useRef<Array<THREE.Group | null>>([]);
  const elbows = useRef<Array<THREE.Group | null>>([]);
  const phase = useRef(Math.random() * Math.PI * 2);

  const shirt = mat(a.primaryColor, 0.75);
  const shorts = mat(a.secondaryColor, 0.8);
  const skin = mat(SKIN, 0.55);
  const shoe = mat(SHOE, 0.5);
  const bibMat = bib ? mat(bib, 0.85) : null;

  useFrame((_, dt) => {
    const p = pose.current;
    if (!p) return;
    const d = Math.min(dt, 0.05);
    const run = Math.min(1, p.speed / 6.5);
    phase.current += d * (4 + p.speed * 1.6);
    const ph = phase.current;
    const swing = Math.sin(ph) * (0.15 + 0.75 * run);
    const L = legs.current;
    const K = knees.current;
    const A = arms.current;
    const E = elbows.current;
    let lean = run * 0.22;
    let crouch = 0;
    // Defaults: running cycle
    const legL = swing;
    const legR = -swing;
    let armL = -swing * 0.9;
    let armR = swing * 0.9;
    let armLz = 0.1;
    let armRz = -0.1;
    let elbowL = 0.3 + run * 0.9;
    let elbowR = 0.3 + run * 0.9;
    const t = p.actionTime;
    switch (p.action) {
      case "throw": {
        const k = t < 0.18 ? t / 0.18 : Math.max(0, 1 - (t - 0.18) / 0.3);
        armR = THREE.MathUtils.lerp(armR, t < 0.18 ? -2.7 : 0.9, k);
        elbowR = THREE.MathUtils.lerp(elbowR, 0.4, k);
        lean += 0.1 * k;
        break;
      }
      case "catch":
        armL = armR = 1.3;
        elbowL = elbowR = 0.5;
        armLz = 0.25;
        armRz = -0.25;
        break;
      case "celebrate": {
        const k = Math.min(1, t * 4);
        armL = armR = -2.9 * k + Math.sin(t * 10) * 0.15;
        armLz = 0.35;
        armRz = -0.35;
        elbowL = elbowR = 0.2;
        break;
      }
      case "keeper": {
        crouch = 0.12;
        armL = armR = 0.4;
        armLz = 0.9 + p.lean * 0.6;
        armRz = -0.9 + p.lean * 0.6;
        elbowL = elbowR = 0.3;
        lean = 0.15;
        break;
      }
      case "jump":
        armL = armR = 2.6;
        armLz = 0.2;
        armRz = -0.2;
        break;
    }
    const k = 1 - Math.exp(-d * 18);
    const set = (g: THREE.Group | null | undefined, x: number, z = 0) => {
      if (!g) return;
      g.rotation.x += (x - g.rotation.x) * k;
      g.rotation.z += (z - g.rotation.z) * k;
    };
    set(L[0], legL + crouch * 2);
    set(L[1], legR + crouch * 2);
    set(K[0], -(Math.max(0, -Math.sin(ph)) * 1.2 * run + 0.1 + crouch * 3));
    set(K[1], -(Math.max(0, Math.sin(ph)) * 1.2 * run + 0.1 + crouch * 3));
    set(A[0], armL, armLz);
    set(A[1], armR, armRz);
    set(E[0], elbowL);
    set(E[1], elbowR);
    if (torso.current) {
      torso.current.rotation.x += (-lean - torso.current.rotation.x) * k;
      const tz = p.action === "keeper" ? -p.lean * 0.5 : 0;
      torso.current.rotation.z += (tz - torso.current.rotation.z) * k;
    }
    if (root.current) {
      const bounce = p.action === "celebrate" ? Math.abs(Math.sin(t * 9)) * 0.18 : Math.abs(Math.sin(ph)) * 0.04 * run;
      root.current.position.y = (bounce - crouch * 0.9) * s;
    }
  });

  const part = (geo: THREE.BufferGeometry, m: THREE.Material, scale: [number, number, number], position: [number, number, number]) => (
    <mesh geometry={geo} material={m} scale={scale} position={position} castShadow={castShadow} />
  );

  return (
    <group scale={s}>
      <group ref={root}>
        {/* Legs (pivot at hips) */}
        {[-1, 1].map((side, i) => (
          <group key={side} ref={(g) => void (legs.current[i] = g)} position={[side * 0.095 * w, 0.92, 0]}>
            {part(capsule, shorts, [0.075 * w, 0.14, 0.075 * w], [0, -0.13, 0])}
            {part(capsule, skin, [0.058 * w, 0.12, 0.058 * w], [0, -0.32, 0])}
            <group ref={(g) => void (knees.current[i] = g)} position={[0, -0.45, 0]}>
              {part(capsule, skin, [0.052 * w, 0.17, 0.052 * w], [0, -0.21, 0])}
              {part(box, shoe, [0.1, 0.07, 0.24], [0, -0.42, -0.04])}
            </group>
          </group>
        ))}
        {/* Torso (pivot at pelvis) */}
        <group ref={torso} position={[0, 0.95, 0]}>
          {part(capsule, shorts, [0.15 * w, 0.06, 0.1 * w], [0, 0.02, 0])}
          {part(capsule, shirt, [0.165 * w, 0.2, 0.11 * w], [0, 0.27, 0])}
          {bibMat && part(capsule, bibMat, [0.172 * w, 0.17, 0.118 * w], [0, 0.3, 0])}
          {part(capsule, skin, [0.05, 0.04, 0.05], [0, 0.55, 0])}
          {part(sphere, skin, [0.105, 0.125, 0.115], [0, 0.69, 0])}
          {/* Visor-like face plate so facing direction is readable */}
          {part(box, shoe, [0.13, 0.035, 0.02], [0, 0.71, -0.105])}
          {/* Arms (pivot at shoulders) */}
          {[-1, 1].map((side, i) => (
            <group key={side} ref={(g) => void (arms.current[i] = g)} position={[side * 0.215 * w, 0.46, 0]}>
              {part(capsule, shirt, [0.055 * w, 0.08, 0.055 * w], [0, -0.07, 0])}
              {part(capsule, skin, [0.045 * w, 0.08, 0.045 * w], [0, -0.2, 0])}
              <group ref={(g) => void (elbows.current[i] = g)} position={[0, -0.29, 0]}>
                {part(capsule, skin, [0.04 * w, 0.1, 0.04 * w], [0, -0.13, 0])}
                {part(sphere, skin, [0.05, 0.055, 0.04], [0, -0.28, 0])}
              </group>
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------- GLB support
const ONE_SHOT = new Set(["throw", "catch", "jump", "stagger"]);

/**
 * Skinned GLB avatar. Each instance gets its own skeleton (SkeletonUtils.clone)
 * and its own recoloured materials so team bibs work on a shared model.
 * Locomotion clips are blended walk → run → sprint with playback rate matched
 * to ground speed so feet don't slide.
 */
function GLBAvatar({ character, pose, bib, castShadow = true }: AvatarProps) {
  const spec = character.model!;
  const gltf = useGLTF(spec.url);
  const tiltGroup = useRef<THREE.Group>(null);
  const a = character.appearance;
  const primary = bib ?? a.primaryColor;

  const scene = useMemo(() => {
    const clone = cloneSkinned(gltf.scene);
    const prim = new Set(spec.tint?.primary ?? []);
    const sec = new Set(spec.tint?.secondary ?? []);
    const cache = new Map<THREE.Material, THREE.Material>();
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false; // skinned bounds don't follow animation
      const swap = (m: THREE.Material) => {
        let c = cache.get(m);
        if (!c) {
          c = m.clone();
          const std = c as THREE.MeshStandardMaterial;
          if (prim.has(m.name) && std.color) std.color.set(primary);
          else if (sec.has(m.name) && std.color) std.color.set(a.secondaryColor);
          std.roughness = 0.7;
          std.metalness = 0;
          cache.set(m, c);
        }
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
    return clone;
  }, [gltf.scene, spec.tint, primary, a.secondaryColor, castShadow]);

  useEffect(
    () => () => {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
      });
    },
    [scene],
  );

  // Own mixer (instead of drei's useAnimations) so clips follow game time:
  // slow-motion and pause freeze the bodies too.
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const actions = useMemo(() => {
    const out: Record<string, THREE.AnimationAction> = {};
    for (const c of gltf.animations) out[c.name] = mixer.clipAction(c);
    return out;
  }, [gltf.animations, mixer]);
  useEffect(() => () => void mixer.stopAllAction(), [mixer]);
  const current = useRef<string | null>(null);
  const tilt = useRef(0);

  const heightScale = spec.nativeHeight ? a.height / spec.nativeHeight : 1;
  const width = a.build === "slim" ? 0.93 : a.build === "broad" ? 1.08 : 1;
  const baseScale = (spec.scale ?? 1) * heightScale;

  useFrame((_, dt) => {
    const p = pose.current;
    if (!p) return;
    const map = spec.animations ?? {};
    const sp = p.speed;
    let clip: string | undefined;
    let rate = 1;
    const locomotion = p.action === "run" || p.action === "idle";
    if (locomotion) {
      const norm = sp / heightScale; // speed in the model's native units
      if (sp > 5.6 && map.sprint) {
        clip = map.sprint;
        rate = spec.sprintClipSpeed ? norm / spec.sprintClipSpeed : 1;
      } else if (sp > 2.2 && map.run) {
        clip = map.run;
        rate = spec.runClipSpeed ? norm / spec.runClipSpeed : 1;
      } else if (sp > 0.3 && (map.walk ?? map.run)) {
        clip = map.walk ?? map.run;
        const ref = map.walk ? spec.walkClipSpeed : spec.runClipSpeed;
        rate = ref ? norm / ref : 1;
      } else clip = map.idle;
      rate = THREE.MathUtils.clamp(rate, 0.55, 1.9);
    } else {
      clip = map[p.action === "keeper" ? "keeperReady" : p.action] ?? map.idle;
    }

    if (clip && actions[clip]) {
      const act = actions[clip]!;
      if (clip !== current.current) {
        const prev = current.current ? actions[current.current] : null;
        const oneShot = ONE_SHOT.has(p.action);
        act.reset();
        act.enabled = true;
        act.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
        act.clampWhenFinished = oneShot;
        if (prev) act.crossFadeFrom(prev, oneShot ? 0.08 : 0.2, false);
        act.play();
        current.current = clip;
      }
      act.timeScale = locomotion ? rate : 1;
    }
    mixer.update(Math.min(dt, 0.1) * CameraEffects.timeScale);

    // Keeper dive: tilt the whole body sideways.
    const want = p.action === "keeper" ? p.lean * 0.75 : 0;
    tilt.current += (want - tilt.current) * Math.min(1, dt * 10);
    if (tiltGroup.current) tiltGroup.current.rotation.z = tilt.current;
  });

  return (
    <group ref={tiltGroup} position-y={(spec.yOffset ?? 0) + 0.9 * a.height / 1.75} >
      <group position-y={-0.9 * a.height / 1.75}>
        <group rotation-y={spec.rotationY ?? 0} scale={[baseScale * width, baseScale, baseScale * width]}>
          <primitive object={scene} />
        </group>
      </group>
    </group>
  );
}
