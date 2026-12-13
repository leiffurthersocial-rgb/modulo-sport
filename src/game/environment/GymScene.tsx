"use client";

import { Suspense, useEffect, useMemo } from "react";
import { GymProps } from "./GymProps";
import { Atmosphere } from "./Atmosphere";
import { Banners } from "./Banners";
import { FloorReflector } from "./FloorReflector";
import { useThree } from "@react-three/fiber";
import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import type { QualityProfile } from "@/game/core/quality";
import { buildGym } from "./gymBuilder";
import type { GymConfig, MaterialId, ModelOverride } from "./gymTypes";
import { NO_SHADOW_CAST, useGymMaterials } from "./materials";
import { CourtMarkings } from "./CourtMarkings";
import { useDebug } from "@/stores/debugStore";
import { Scoreboard, WallClock } from "./GymFeatures";

interface GymSceneProps {
  gym: GymConfig;
  quality: QualityProfile;
  shadows: number;
  /** Sport whose floor lines should be emphasised. */
  highlightSport?: string;
}

/**
 * The complete sports hall: structure, equipment, markings, lighting and
 * static colliders — all generated from the GymConfig.
 */
export function GymScene({ gym, quality, shadows, highlightSport }: GymSceneProps) {
  const build = useMemo(() => buildGym(gym, quality.detail), [gym, quality.detail]);
  const greybox = useDebug((d) => d.greybox);
  const materials = useGymMaterials(gym, quality.textures && !greybox, greybox, quality.detail >= 2);
  const hideGreybox = gym.models.some((m) => m.part === "structure" && m.replacesGreybox);

  useEffect(() => () => build.geometries.forEach((g) => g.dispose()), [build]);

  return (
    <group>
      {!hideGreybox &&
        [...build.geometries.entries()].map(([mat, geometry]) => (
          <mesh
            key={mat}
            geometry={geometry}
            material={materials[mat as MaterialId]}
            castShadow={shadows > 0 && !NO_SHADOW_CAST.has(mat)}
            receiveShadow={shadows > 0}
          />
        ))}
      <CourtMarkings gym={gym} highlight={highlightSport} greybox={greybox} />
      {build.scoreboards.map((f, i) => (
        <Scoreboard key={i} feature={f} />
      ))}
      {build.clocks.map((f, i) => (
        <WallClock key={i} feature={f} />
      ))}
      <GymLighting gym={gym} quality={quality} shadows={shadows} lights={build.lights} />
      {quality.detail >= 1 && !greybox && (
        <Suspense fallback={null}>
          <GymProps gym={gym} shadows={shadows > 0} />
        </Suspense>
      )}
      {quality.detail >= 1 && !greybox && <Atmosphere gym={gym} detail={quality.detail} />}
      {!greybox && <Banners gym={gym} />}
      {quality.detail >= 2 && quality.textures && !greybox && <FloorReflector gym={gym} floor={materials.floor} />}
      <GymColliders build={build} />
      {gym.models.length > 0 && (
        <Suspense fallback={null}>
          {gym.models.map((m) => (
            <ModelOverrideMesh key={m.url} model={m} />
          ))}
        </Suspense>
      )}
    </group>
  );
}

function GymColliders({ build }: { build: ReturnType<typeof buildGym> }) {
  return (
    <RigidBody type="fixed" colliders={false} friction={0.8} restitution={0.5}>
      {build.colliders.map((c, i) => (
        <CuboidCollider key={i} args={c.halfExtents} position={c.position} rotation={[0, c.rotationY, 0]} />
      ))}
    </RigidBody>
  );
}

function GymLighting({
  gym,
  quality,
  shadows,
  lights,
}: {
  gym: GymConfig;
  quality: QualityProfile;
  shadows: number;
  lights: [number, number, number][];
}) {
  const l = gym.lighting;
  const { length: L, width: W, height: H } = gym.dimensions;
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    gl.toneMappingExposure = l.exposure;
    scene.background = new THREE.Color(l.fog?.color ?? "#d9dcde");
    scene.fog = l.fog ? new THREE.Fog(l.fog.color, l.fog.near, l.fog.far) : null;
    scene.environmentIntensity = l.environmentIntensity;
    return () => {
      scene.fog = null;
    };
  }, [scene, gl, l]);

  const key = useMemo(() => {
    const light = new THREE.DirectionalLight(l.key.color, l.key.intensity);
    light.position.set(...l.key.position);
    light.target.position.set(0, 0, 0);
    return light;
  }, [l.key]);

  useEffect(() => {
    key.castShadow = shadows > 0;
    if (shadows > 0) {
      key.shadow.mapSize.set(shadows, shadows);
      const cam = key.shadow.camera;
      const ext = Math.max(L, W) / 2 + 2;
      cam.left = -ext;
      cam.right = ext;
      cam.top = ext;
      cam.bottom = -ext;
      cam.near = 1;
      cam.far = 70;
      cam.updateProjectionMatrix();
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.03;
      key.shadow.radius = 3;
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
  }, [key, shadows, L, W]);

  return (
    <>
      <hemisphereLight args={[l.hemisphere.sky, l.hemisphere.ground, l.hemisphere.intensity]} />
      <ambientLight color={l.ambient.color} intensity={l.ambient.intensity} />
      <primitive object={key} />
      <primitive object={key.target} />
      <directionalLight color={l.fill.color} intensity={l.fill.intensity} position={l.fill.position} />
      {quality.environmentMap && (
        <Environment resolution={quality.detail >= 2 ? 256 : 128} frames={1} background={false}>
          <color attach="background" args={["#7d8185"]} />
          {lights.map((p, i) => (
            <Lightformer key={i} form="rect" intensity={quality.detail >= 2 ? 7 : 6} position={[p[0], H - 0.2, p[2]]} rotation-x={Math.PI / 2} scale={[1.6, 0.6, 1]} />
          ))}
          <Lightformer form="rect" intensity={2.2} color="#eef5ff" position={[0, H * 0.75, -W / 2]} scale={[L, 2, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#c08a4e" position={[0, 0.05, 0]} rotation-x={-Math.PI / 2} scale={[L, W, 1]} />
        </Environment>
      )}
    </>
  );
}

function ModelOverrideMesh({ model }: { model: ModelOverride }) {
  const gltf = useGLTF(model.url);
  return (
    <primitive
      object={gltf.scene}
      position={model.position ?? [0, 0, 0]}
      rotation={model.rotation ?? [0, 0, 0]}
      scale={model.scale ?? 1}
    />
  );
}
