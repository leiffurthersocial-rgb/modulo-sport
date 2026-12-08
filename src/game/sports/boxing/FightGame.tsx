"use client";

import { useHumanFactors } from "@/game/characters/useHumanFactors";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CapsuleCollider, CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useApp, getApp } from "@/stores/appStore";
import { CameraEffects } from "@/game/core/CameraEffects";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { Groups } from "@/game/core/physicsGroups";
import { PlayerController } from "@/game/player/PlayerController";
import { playerRuntime } from "@/game/player/playerRuntime";
import { fpHands, handsReset } from "@/game/player/fpHands";
import { skinColorOf } from "@/game/characters/skin";
import { CharacterRegistry } from "@/game/characters/CharacterRegistry";
import { CharacterAvatar, type AvatarPose } from "@/game/characters/CharacterAvatar";
import { DebugRegistry, type DebugCommand } from "@/game/core/debug/DebugRegistry";
import { getMatch } from "@/stores/matchStore";
import { FightSim, MOVES, type Fighter, type FightMove } from "./FightSim";
import { FIGHT_RULES } from ".";

/** Boxing scene: a ring with corner posts and ropes, the AI opponent and you. */
export function FightGame() {
  const sim = useMemo(() => {
    const { setup, selectedCharacterId } = getApp();
    return new FightSim({ difficulty: setup.difficulty, humanCharacterId: selectedCharacterId });
  }, []);

  const human = CharacterRegistry.get(sim.human.character.id);
  const factors = useHumanFactors(human, sim.human);

  useEffect(() => {
    sim.placeHuman();
  }, [sim]);

  useEffect(() => {
    const commands: DebugCommand[] = [
      ...(Object.keys(MOVES) as FightMove[]).map<DebugCommand>((m) => ({ group: "Opponent", label: MOVES[m].label, run: () => sim.debugOpponentStrike(m) })),
      { group: "Opponent", label: "low health", run: () => (sim.opponent.hp = 8) },
      { group: "Me", label: "low health", run: () => (sim.human.hp = 8) },
      { group: "Me", label: "full health", run: () => (sim.human.hp = 100) },
    ];
    const info = (): Array<[string, string]> => {
      const h = sim.human;
      const o = sim.opponent;
      const d = Math.hypot(h.pos.x - o.pos.x, h.pos.z - o.pos.z);
      return [
        ["phase", `${sim.phase} round ${sim.round}`],
        ["distance", d.toFixed(2)],
        ["me", `${Math.ceil(h.hp)} hp ${h.move ?? ""} ${h.blocking ? "block" : ""} ${h.stun > 0 ? "stun" : ""}`],
        ["opponent", `${o.name} ${Math.ceil(o.hp)} hp ${o.move ?? ""} ${o.blocking ? "block" : ""} ${o.pose.action}`],
      ];
    };
    return DebugRegistry.register(commands, info);
  }, [sim]);

  const scene = useThree((st) => st.scene);
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("debug")) return;
    const w = window as unknown as Record<string, unknown>;
    w.__scene = scene;
    w.__sim = sim;
    w.__player = playerRuntime;
    w.__THREE = THREE;
    w.__input = InputManager;
    return () => {
      delete w.__sim;
      delete w.__player;
    };
  }, [sim, scene]);

  useEffect(() => {
    handsReset();
    fpHands.skin = skinColorOf(sim.human.character);
    fpHands.sleeve = sim.human.character.appearance.primaryColor;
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
      playerRuntime.frozen = false;
      playerRuntime.speedMultiplier = 1;
      getMatch().patch({ fight: null, actionLabels: null, customHints: null });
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

  const spawn = sim.humanSpawn.toArray() as [number, number, number];

  return (
    <group>
      <PlayerController spawn={spawn} spawnYaw={-Math.PI / 2} bodyHeight={human.appearance.height} factors={factors} jumpEnabled={false} />
      <Ring />
      <OpponentView fighter={sim.opponent} />
    </group>
  );
}

// ---------------------------------------------------------------- ring
const RING_COLOR = "#2f62c9";

function Ring() {
  const h = FIGHT_RULES.ringHalf;
  const wall = 0.1;
  const ropeHeights = [0.55, 0.95, 1.35];
  const corners: Array<[number, number]> = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  return (
    <group>
      {/* Mat with a lighter border band */}
      <mesh position={[0, 0.01, 0]} receiveShadow>
        <boxGeometry args={[h * 2 + 0.6, 0.02, h * 2 + 0.6]} />
        <meshStandardMaterial color="#d8dde3" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.022, 0]} receiveShadow>
        <boxGeometry args={[h * 2, 0.006, h * 2]} />
        <meshStandardMaterial color={RING_COLOR} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.027, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.9, 1.0, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.75} />
      </mesh>
      {/* Corner posts and ropes */}
      {corners.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position-y={0.8} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 1.6, 12]} />
            <meshStandardMaterial color="#cfd3d8" metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position-y={1.1}>
            <boxGeometry args={[0.18, 0.9, 0.18]} />
            <meshStandardMaterial color={i % 2 ? "#d9481f" : RING_COLOR} roughness={0.7} />
          </mesh>
        </group>
      ))}
      {corners.map(([x1, z1], i) => {
        const [x2, z2] = corners[(i + 1) % 4];
        const len = Math.hypot(x2 - x1, z2 - z1);
        const yaw = Math.atan2(x2 - x1, z2 - z1);
        return ropeHeights.map((y) => (
          // Cylinder axis (Y) tipped onto Z, then turned to point along the side.
          <mesh key={`${i}-${y}`} position={[(x1 + x2) / 2, y, (z1 + z2) / 2]} rotation={new THREE.Euler(Math.PI / 2, yaw, 0, "YXZ")}>
            <cylinderGeometry args={[0.018, 0.018, len, 8]} />
            <meshStandardMaterial color="#f1f2f4" roughness={0.5} />
          </mesh>
        ));
      })}
      {/* Invisible walls on the rope line keep you in the ring. */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[wall, 1.5, h]} position={[-h - wall, 1.5, 0]} collisionGroups={Groups.environment} />
        <CuboidCollider args={[wall, 1.5, h]} position={[h + wall, 1.5, 0]} collisionGroups={Groups.environment} />
        <CuboidCollider args={[h, 1.5, wall]} position={[0, 1.5, -h - wall]} collisionGroups={Groups.environment} />
        <CuboidCollider args={[h, 1.5, wall]} position={[0, 1.5, h + wall]} collisionGroups={Groups.environment} />
      </RigidBody>
    </group>
  );
}

// ---------------------------------------------------------------- opponent
function OpponentView({ fighter }: { fighter: Fighter }) {
  const body = useRef<RapierRigidBody>(null);
  const group = useRef<THREE.Group>(null);
  const pose = useRef<AvatarPose>(fighter.pose);
  const h = fighter.character.appearance.height;
  const half = Math.max(0.4, (h - 0.6) / 2);

  useEffect(() => {
    fighter.body = body.current;
    return () => {
      fighter.body = null;
    };
  }, [fighter]);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    g.position.set(fighter.pos.x, fighter.pos.y + 0.02, fighter.pos.z);
    g.rotation.y = fighter.yaw;
  }, -24);

  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={fighter.pos.toArray()} userData={{ kind: "athlete" }}>
        <CapsuleCollider args={[half, 0.3]} position={[0, half + 0.3, 0]} collisionGroups={Groups.ai} />
      </RigidBody>
      <group ref={group}>
        <CharacterAvatar character={fighter.character} pose={pose} />
      </group>
    </>
  );
}
