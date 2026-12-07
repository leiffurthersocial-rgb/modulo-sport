"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useApp, getApp } from "@/stores/appStore";
import { defaultGym } from "@/data/environment/gym.default";
import { CameraEffects } from "@/game/core/CameraEffects";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { PlayerController } from "@/game/player/PlayerController";
import { CharacterRegistry, attributeFactors } from "@/game/characters/CharacterRegistry";
import { handballSport } from ".";
import { HandballSim } from "./HandballSim";
import { rulesForPreset } from "./handballRules";
import type { HandballModeId, TrainingState } from "./handballModes";
import { playerRuntime } from "@/game/player/playerRuntime";
import { GoalAreaZone } from "./GoalAreaZone";
import { AbilityState, HANDBALL_ABILITIES } from "./handballAbilities";
import { HandballGoal } from "./HandballGoal";
import { HandballBall } from "./HandballBall";
import { AthleteView } from "./AthleteView";

const TEAM_COLORS = ["#c6ff3d", "#ff7a2f"];

/**
 * Handball scene: builds a HandballSim from the match setup and renders
 * goals, ball, AI players and the first-person controller. All game logic
 * lives in HandballSim / handballAI / handballModes.
 */
export function HandballGame() {
  const sim = useMemo(() => {
    const { setup, selectedCharacterId } = getApp();
    const rules = rulesForPreset(setup.rulesPreset);
    rules.teamSize = setup.teamSize;
    rules.matchDuration = setup.duration;
    return new HandballSim({
      modeId: setup.modeId as HandballModeId,
      rules,
      difficulty: setup.difficulty,
      humanCharacterId: selectedCharacterId,
      hall: defaultGym.dimensions,
      ballRadius: handballSport.ball.radius,
    });
  }, []);

  const human = CharacterRegistry.get(sim.human.character.id);
  const factors = useMemo(() => attributeFactors(human.attributes), [human]);

  // `?debug` in the URL exposes the simulation for automated tests / tinkering.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("debug")) return;
    const w = window as unknown as Record<string, unknown>;
    w.__sim = sim;
    w.__player = playerRuntime;
    w.__THREE = THREE;
    w.__abilities = { HANDBALL_ABILITIES, AbilityState };
    return () => {
      delete w.__sim;
      delete w.__player;
    };
  }, [sim]);

  useEffect(() => {
    CameraEffects.clear();
    AudioManager.setMusic(false);
    AudioManager.setAmbience(true);
    return () => {
      InputManager.enabled = false;
      InputManager.exitPointerLock();
      AudioManager.setAmbience(false);
    };
  }, []);

  useFrame((_, delta) => {
    const app = useApp.getState();
    const active = app.screen === "game" && !app.paused;
    InputManager.enabled = active;
    if (!active) return;
    const real = Math.min(delta, 0.05);
    sim.update(real * CameraEffects.timeScale, real);
  }, -25);

  const others = sim.athletes.filter((a) => !a.isHuman);
  const training = (sim as unknown as { training?: TrainingState }).training;

  return (
    <group>
      <PlayerController spawn={[-3, 0, 0]} spawnYaw={-Math.PI / 2} bodyHeight={human.appearance.height} factors={factors} />
      {sim.goals.map((g) => (
        <HandballGoal key={g.team} goal={g} spec={sim.cfg.rules.goal} sim={sim} />
      ))}
      {sim.goals.map((g) => (
        <GoalAreaZone key={`zone-${g.team}`} goal={g} sim={sim} />
      ))}
      <HandballBall sim={sim} spec={handballSport.ball} />
      {others.map((a) => (
        <AthleteView key={a.id} athlete={a} color={TEAM_COLORS[a.team]} />
      ))}
      {training && <TrainingTargets state={training} />}
    </group>
  );
}

function TrainingTargets({ state }: { state: TrainingState }) {
  const refs = useRef<Array<THREE.Mesh | null>>([]);
  useFrame(() => {
    const t = performance.now() / 1000;
    state.targets.forEach((_, i) => {
      const m = refs.current[i];
      if (!m) return;
      const mat = m.material as THREE.MeshBasicMaterial;
      const lit = i === state.lit;
      mat.color.set(lit ? (state.flash > 0 ? "#ffffff" : "#c6ff3d") : "#3a3e45");
      mat.opacity = lit ? 0.75 + Math.sin(t * 6) * 0.2 : 0.35;
      const s = lit ? 1 + Math.sin(t * 6) * 0.04 : 0.9;
      m.scale.setScalar(s);
    });
  });
  return (
    <group>
      {state.targets.map((p, i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} position={p} rotation-y={-Math.PI / 2}>
          <ringGeometry args={[0.18, 0.3, 32]} />
          <meshBasicMaterial transparent toneMapped={false} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}
