"use client";

import { useDebug } from "@/stores/debugStore";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Physics, useRapier } from "@react-three/rapier";
import { AdaptiveDpr, Stats } from "@react-three/drei";
import * as THREE from "three";
import { useApp } from "@/stores/appStore";
import { useSettings } from "@/stores/settingsStore";
import { defaultGym } from "@/data/environment/gym.default";
import { GymScene } from "./environment/GymScene";
import { BATTERY_SAVER_FPS, effectiveProfile, shadowMapSize } from "./core/quality";
import { InputManager } from "./core/InputManager";
import { AudioManager } from "./core/audio/AudioManager";
import { CameraEffects } from "./core/CameraEffects";
import { MenuCameraRig } from "./MenuCameraRig";
import { PostFx } from "./PostFx";
import { SportGame } from "./sports/registry/SportGame";
import { CharacterShowcase } from "./characters/CharacterShowcase";
import { useGLTF } from "@react-three/drei";
import { roster } from "@/data/characters/roster";

// Start downloading character models during boot so the first match never pops in.
for (const url of new Set(roster.flatMap((c) => (c.model ? [c.model.url, ...(c.model.animationsUrl ? [c.model.animationsUrl] : [])] : [])))) useGLTF.preload(url);

/**
 * Single persistent WebGL canvas. The gym stays loaded across menus and
 * matches so transitions are instant; screen state decides what else is
 * mounted (menu camera, character showcase, or a sport game).
 */
export function GameCanvas() {
  const sportId = useApp((st) => st.setup.sportId);
  const physicsDebug = useDebug((st) => st.physicsDebug);
  const quality = useSettings((s) => s.quality);
  const shadowSetting = useSettings((s) => s.shadows);
  const showFps = useSettings((s) => s.showFps);
  const batterySaver = useSettings((s) => s.batterySaver);
  const profile = effectiveProfile(quality, batterySaver);
  const shadows = batterySaver ? 0 : shadowMapSize(quality, shadowSetting);

  return (
    <Canvas
      key={`${profile.antialias}`}
      frameloop={batterySaver ? "demand" : "always"}
      className="!fixed inset-0"
      shadows={shadows > 0 ? { type: THREE.PCFShadowMap } : false}
      dpr={profile.dpr}
      gl={{ antialias: profile.antialias, powerPreference: batterySaver ? "low-power" : "high-performance", stencil: false }}
      camera={{ fov: 90, near: 0.05, far: 120, position: [0, 3, 10] }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        InputManager.attach(gl.domElement);
      }}
    >
      <AdaptiveDpr pixelated={false} />
      {batterySaver && <FrameLimiter />}
      <Suspense fallback={null}>
        <Physics timeStep="vary" paused gravity={[0, -9.81, 0]} debug={physicsDebug}>
          <PhysicsStepper />
          <GymScene gym={defaultGym} quality={profile} shadows={shadows} highlightSport={sportId} />
          <ScreenContent />
        </Physics>
      </Suspense>
      <FrameServices />
      <PostFx level={profile.post} />
      {showFps && <Stats className="!left-auto !right-0" />}
    </Canvas>
  );
}

/**
 * Battery saver: the canvas runs on demand and this ticker requests frames
 * at a capped rate — 30 fps in a live match, 15 fps in menus or while paused.
 */
function FrameLimiter() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const app = useApp.getState();
      const fps = app.screen === "game" && !app.paused ? BATTERY_SAVER_FPS.game : BATTERY_SAVER_FPS.idle;
      if (t - last >= 1000 / fps - 2) {
        last = t;
        invalidate();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [invalidate]);
  return null;
}

function ScreenContent() {
  const screen = useApp((s) => s.screen);
  const sessionKey = useApp((s) => s.sessionKey);
  const settingsReturn = useApp((s) => s.settingsReturn);
  const inGame = screen === "game" || screen === "loading" || screen === "results" || (screen === "settings" && settingsReturn === "game");
  return (
    <>
      {inGame ? <SportGame key={sessionKey} /> : <MenuCameraRig />}
      {screen === "characters" && <CharacterShowcase />}
    </>
  );
}

/**
 * Steps the physics world manually so we control pause and slow motion.
 * Large frames are split into ≤ 1/60 s sub-steps for stable ball physics.
 */
function PhysicsStepper() {
  const { step } = useRapier();
  useFrame((_, delta) => {
    const app = useApp.getState();
    if (app.paused || app.screen !== "game") return;
    const dt = Math.min(delta, 0.1) * CameraEffects.timeScale;
    const sub = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < sub; i++) step(dt / sub);
  }, -20);
  return null;
}

/** Per-frame services: camera effects, audio listener, input frame end. */
function FrameServices() {
  const camera = useThree((s) => s.camera);
  const fwd = useMemo(() => new THREE.Vector3(), []);
  const frame = useRef(0);
  useFrame((_, delta) => {
    const paused = useApp.getState().paused;
    if (!paused) CameraEffects.update(Math.min(delta, 0.05));
  }, -40);
  useFrame(() => {
    frame.current++;
    if (frame.current % 2 === 0) {
      camera.getWorldDirection(fwd);
      AudioManager.setListener(camera.position, fwd);
    }
    InputManager.endFrame();
  }, -1);

  useEffect(() => () => InputManager.detach(), []);
  return null;
}
