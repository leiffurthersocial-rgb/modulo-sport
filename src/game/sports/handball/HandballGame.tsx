"use client";

import { AbilityBursts } from "@/game/effects/AbilityBursts";
import { useHumanFactors } from "@/game/characters/useHumanFactors";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useApp, getApp } from "@/stores/appStore";
import { defaultGym } from "@/data/environment/gym.default";
import { CameraEffects } from "@/game/core/CameraEffects";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { PlayerController } from "@/game/player/PlayerController";
import { CharacterRegistry } from "@/game/characters/CharacterRegistry";
import { handballSport } from ".";
import { HandballSim } from "./HandballSim";
import { defaultHandballRules } from "./handballRules";
import type { HandballModeId, TrainingState } from "./handballModes";
import { playerRuntime } from "@/game/player/playerRuntime";
import { fpHands, handsReset } from "@/game/player/fpHands";
import { skinColorOf } from "@/game/characters/skin";
import { getMatch } from "@/stores/matchStore";
import { GoalAreaZone } from "./GoalAreaZone";
import { ABILITY_ORDER, AbilityState, HANDBALL_ABILITIES } from "./handballAbilities";
import { DebugRegistry, type DebugCommand } from "@/game/core/debug/DebugRegistry";
import { aiShoot } from "./handballAI";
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
    const rules = { ...defaultHandballRules };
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
  const factors = useHumanFactors(human, sim.human);

  // Test commands for the debug panel.
  useEffect(() => {
    const T = (x: number, z: number, yaw: number) => () => {
      playerRuntime.teleport(new THREE.Vector3(x, 0, z), yaw);
    };
    const attackX = sim.targetGoal(sim.human.team).x;
    const dir = sim.attackDir(sim.human.team);
    const facing = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    const commands: DebugCommand[] = [
      { group: "Ball", label: "give ball", run: () => sim.giveBall(sim.human) },
      {
        group: "Ball",
        label: "drop ahead",
        run: () => sim.dropBall(new THREE.Vector3(sim.human.pos.x + dir * 2, 1.4, sim.human.pos.z)),
      },
      { group: "Ball", label: "AI shoots", run: () => {
        const mate = sim.athletes.find((a) => a.team !== sim.human.team && a.role === "field");
        if (mate) {
          sim.giveBall(mate, false);
          aiShoot(sim, mate, false);
        }
      } },
      ...ABILITY_ORDER.map<DebugCommand>((id) => ({
        group: "Ability (select + charge)",
        label: HANDBALL_ABILITIES[id].name,
        active: () => sim.human.ability?.def.id === id,
        run: () => {
          sim.human.ability = new AbilityState(HANDBALL_ABILITIES[id], 1);
        },
      })),
      { group: "Ability (select + charge)", label: "recharge", run: () => sim.human.ability && (sim.human.ability.charge = 1) },
      { group: "Teleport", label: "7 m line", run: T(attackX - dir * (sim.geo.penaltyDistance + 0.4), 0, facing) },
      { group: "Teleport", label: "9 m left", run: T(attackX - dir * 9.5, -3.5, facing + 0.35 * dir) },
      { group: "Teleport", label: "centre", run: T(0, 0, facing) },
      { group: "Teleport", label: "own goal", run: T(-attackX + dir * 7, 0, facing) },
      { group: "Match", label: "+1 Lime", run: () => sim.score[0]++ },
      { group: "Match", label: "+1 Orange", run: () => sim.score[1]++ },
      { group: "Match", label: "clock −30 s", run: () => (sim.clock = Math.max(1, sim.clock - 30)) },
      { group: "Match", label: "end in 3 s", run: () => (sim.clock = Math.min(sim.clock, 3)) },
      { group: "Match", label: "throw-off", run: () => {
        sim.setupThrowOff(0);
        sim.setPhase("countdown", 1);
      } },
    ];
    const info = (): Array<[string, string]> => {
      const h = sim.human;
      const ab = h.ability;
      return [
        ["mode", sim.cfg.modeId],
        ["phase", `${sim.phase} ${sim.phaseTimer.toFixed(1)}`],
        ["clock", sim.clock.toFixed(1)],
        ["holder", sim.ball.holder?.name ?? (sim.ball.flight ? `flight:${sim.ball.flight.kind}${sim.ball.flight.special ? `/${sim.ball.flight.special}` : ""}` : "loose")],
        ["ball v", `${sim.ball.vel.length().toFixed(1)} m/s`],
        ["player", `${h.pos.x.toFixed(1)}, ${h.pos.z.toFixed(1)} ${playerRuntime.grounded ? "ground" : "air"}`],
        ["ability", ab ? `${ab.def.id} ${Math.round(ab.charge * 100)}% ${ab.active ? `active ${ab.left.toFixed(1)}s` : ""}${ab.armed ? " armed" : ""}` : "—"],
        ["athletes", `${sim.athletes.length}`],
      ];
    };
    return DebugRegistry.register(commands, info);
  }, [sim]);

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
    handsReset();
    fpHands.sleeve = TEAM_COLORS[sim.human.team];
    fpHands.skin = skinColorOf(sim.human.character);
    return () => handsReset();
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
    // First-person hands follow the ball.
    const holding = sim.ball.holder === sim.human;
    fpHands.grip = holding ? sim.ball.pos : null;
    fpHands.gripHand = "right";
    fpHands.base = holding ? (getMatch().charge > 0 ? "charge" : "hold") : "ready";
    const ab = sim.human.ability;
    const abOn = !!ab && (ab.armed || ab.active);
    const fire = sim.human.onFire > 0;
    fpHands.glow = abOn ? 1 : fire ? 0.9 : 0;
    fpHands.glowColor = abOn ? (ab?.def.color ?? "#ffffff") : "#ff7a1a";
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
      <AbilityBursts />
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
