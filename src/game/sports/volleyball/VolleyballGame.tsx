"use client";

import { AbilityBursts } from "@/game/effects/AbilityBursts";
import { useHumanFactors } from "@/game/characters/useHumanFactors";
import { useEffect, useMemo, useRef } from "react";
import { NameTag } from "@/game/characters/NameTag";
import { SqueakDetector } from "@/game/core/audio/squeaks";
import { useFrame, useThree } from "@react-three/fiber";
import { CapsuleCollider, CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { volleyballGeometry } from "../ballGeometry";
import { useDebug } from "@/stores/debugStore";

import { useApp, getApp } from "@/stores/appStore";
import { defaultGym } from "@/data/environment/gym.default";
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
import { AbilityState } from "../handball/handballAbilities";
import { VB_ABILITY_ORDER, VOLLEYBALL_ABILITIES } from "./volleyballAbilities";
import { VolleyballSim, VB_TEAM_COLORS, type VAthlete, type VModeId } from "./VolleyballSim";
import { volleyballSport, VB_COURT } from ".";

/**
 * Volleyball scene: net + posts, the ball (custom physics in VolleyballSim),
 * AI athletes, landing marker and the first-person controller.
 */
export function VolleyballGame() {
  const sim = useMemo(() => {
    const { setup, selectedCharacterId } = getApp();
    const rules = volleyballSport.defaultRules as { netHeight?: number };
    return new VolleyballSim({
      modeId: (setup.modeId === "spike-practice" ? "spike-practice" : "match") as VModeId,
      teamSize: setup.teamSize,
      difficulty: setup.difficulty,
      pointsToWin: setup.pointsToWin ?? 15,
      netHeight: rules.netHeight ?? 2.35,
      humanCharacterId: selectedCharacterId,
      hallHeight: defaultGym.dimensions.height,
    });
  }, []);

  const human = CharacterRegistry.get(sim.human.character.id);
  const factors = useHumanFactors(human, sim.human);

  // Runs after PlayerController mounted (child effects first).
  useEffect(() => {
    sim.placeHuman();
  }, [sim]);

  useEffect(() => {
    const T = (x: number, z: number) => () => {
      const s = sim.side(sim.human.team);
      playerRuntime.teleport(new THREE.Vector3(s * x, 0, z), sim.human.team === 0 ? -Math.PI / 2 : Math.PI / 2);
    };
    const commands: DebugCommand[] = [
      { group: "Ball", label: "set to me", run: () => sim.debugSetToHuman() },
      { group: "Ball", label: "spike at me", run: () => sim.debugOpponentSpike() },
      { group: "Ball", label: "free ball", run: () => sim.debugFreeBall() },
      { group: "Ball", label: "my serve", run: () => sim.debugHumanServe() },
      ...VB_ABILITY_ORDER.map<DebugCommand>((id) => ({
        group: "Ability (select + charge)",
        label: VOLLEYBALL_ABILITIES[id].name,
        active: () => sim.human.ability?.def.id === id,
        run: () => {
          sim.human.ability = new AbilityState(VOLLEYBALL_ABILITIES[id], 1);
        },
      })),
      { group: "Ability (select + charge)", label: "recharge", run: () => sim.human.ability && (sim.human.ability.charge = 1) },
      { group: "Teleport", label: "at the net", run: T(0.9, 0) },
      { group: "Teleport", label: "attack spot", run: T(2.6, -2) },
      { group: "Teleport", label: "back row", run: T(6.5, 0) },
      { group: "Match", label: "+1 Lime", run: () => sim.score[0]++ },
      { group: "Match", label: "+1 Orange", run: () => sim.score[1]++ },
      { group: "Match", label: "near the end", run: () => sim.endSoon() },
    ];
    const info = (): Array<[string, string]> => {
      const b = sim.ball;
      const h = sim.human;
      const ab = h.ability;
      return [
        ["mode", sim.cfg.modeId],
        ["phase", `${sim.phase} ${sim.phaseTimer.toFixed(1)}`],
        ["ball", b.held ? `held: ${b.held.name}` : b.inPlay ? `${b.lastKind ?? ""}${b.special ? `/${b.special}` : ""}` : "dead"],
        ["touches", `${b.touchTeam === null ? "—" : sim.teamNames[b.touchTeam]} ${b.touches}`],
        ["ball v", `${b.vel.length().toFixed(1)} m/s  y ${b.pos.y.toFixed(2)}`],
        ["receivers", sim.receiver.map((r) => r?.name ?? "—").join(" / ")],
        ["player", `${h.pos.x.toFixed(1)}, ${h.pos.z.toFixed(1)} ${playerRuntime.grounded ? "ground" : "air"}`],
        ["ability", ab ? `${ab.def.id} ${Math.round(ab.charge * 100)}% ${ab.active ? `active ${ab.left.toFixed(1)}s` : ""}${ab.armed ? " armed" : ""}` : "—"],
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
    w.__abilities = { VOLLEYBALL_ABILITIES, AbilityState };
    w.__input = InputManager;
    return () => {
      delete w.__sim;
      delete w.__player;
    };
  }, [sim, scene]);

  useEffect(() => {
    handsReset();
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
      playerRuntime.frozen = false;
      playerRuntime.gravityScale = 1;
      playerRuntime.timeImmune = false;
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
  const spawn = sim.human.home.toArray() as [number, number, number];

  return (
    <group>
      <PlayerController spawn={spawn} spawnYaw={-Math.PI / 2} bodyHeight={human.appearance.height} factors={factors} jumpEnabled jumpScale={1.2} gravity={19} />
      <Net sim={sim} />
      <VbBall sim={sim} />
      <LandingMarker sim={sim} />
      {sim.cfg.modeId === "spike-practice" && <PracticeTarget sim={sim} />}
      <AbilityBursts />
      <AimMarker sim={sim} />
      {others.map((a) => (
        <VbAthleteView key={a.id} athlete={a} color={VB_TEAM_COLORS[a.team]} />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- net
function netTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = "rgba(20,22,26,0.95)";
  g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9.5 / 0.1, 1 / 0.1);
  t.anisotropy = 4;
  return t;
}

function Net({ sim }: { sim: VolleyballSim }) {
  const top = sim.netTop;
  const width = 9.5;
  const mesh = useRef<THREE.Group>(null);
  const tex = useMemo(() => netTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  useFrame(() => {
    const g = mesh.current;
    if (!g) return;
    const age = sim.time - sim.netShake.t;
    const amp = age < 0.8 ? Math.exp(-age * 5) * Math.sin(age * 40) * 0.07 : 0;
    g.position.x = amp;
  });
  const postH = top + 0.15;
  return (
    <group>
      {/* Player-blocking wall along the centre line (invisible). */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.04, 2, 6]} position={[0, 2, 0]} collisionGroups={Groups.environment} />
      </RigidBody>
      <group ref={mesh}>
        <mesh position={[0, top - 0.5, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[width, 1]} />
          <meshBasicMaterial map={tex} transparent alphaTest={0.3} side={THREE.DoubleSide} />
        </mesh>
        {/* Top tape + bottom cable */}
        <mesh position={[0, top - 0.035, 0]}>
          <boxGeometry args={[0.02, 0.07, width]} />
          <meshStandardMaterial color="#f6f6f2" roughness={0.6} />
        </mesh>
        <mesh position={[0, top - 1, 0]}>
          <boxGeometry args={[0.015, 0.04, width]} />
          <meshStandardMaterial color="#e8e8e2" />
        </mesh>
        {/* Antennas: red/white */}
        {[-1, 1].map((s) => (
          <group key={s} position={[0, top - 1, s * VB_COURT.halfWidth]}>
            {Array.from({ length: 9 }, (_, i) => (
              <mesh key={i} position={[0, 0.1 + i * 0.2, 0]}>
                <cylinderGeometry args={[0.01, 0.01, 0.2, 6]} />
                <meshStandardMaterial color={i % 2 ? "#ffffff" : "#e2313b"} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
      {/* Posts with pads */}
      {[-1, 1].map((s) => (
        <group key={s} position={[0, 0, s * 5.0]}>
          <mesh position-y={postH / 2} castShadow>
            <cylinderGeometry args={[0.05, 0.05, postH, 12]} />
            <meshStandardMaterial color="#cfd3d8" metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position-y={0.9}>
            <cylinderGeometry args={[0.14, 0.14, 1.8, 16]} />
            <meshStandardMaterial color="#2f62c9" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.5, 0.06, 0.5]} />
            <meshStandardMaterial color="#2a2d31" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- ball
const TRAIL = 20;
function specialColor(s: string | null) {
  if (s === "thunder") return VOLLEYBALL_ABILITIES.thunder.color;
  if (s === "float") return VOLLEYBALL_ABILITIES.float.color;
  if (s === "sky") return VOLLEYBALL_ABILITIES.skyspike.color;
  if (s === "quick") return VOLLEYBALL_ABILITIES.turbo.color;
  return "#ffd23f";
}

function VbBall({ sim }: { sim: VolleyballSim }) {
  const greybox = useDebug((d) => d.greybox);
  const R = volleyballSport.ball.radius;
  const ballGeo = useMemo(() => volleyballGeometry(R, ["#f6f3e6", "#2f62c9", "#ffd23f"]), [R]);
  const ball = useRef<THREE.Mesh>(null);
  const shadow = useRef<THREE.Mesh>(null);
  const trail = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => new THREE.SphereGeometry(1, 10, 8), []);
  const trailMat = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [],
  );
  const st = useRef({ pts: Array.from({ length: TRAIL }, () => new THREE.Vector3()), head: 0, count: 0, hit: -1, fade: 0 });
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const spin = useMemo(() => new THREE.Vector3(), []);
  useEffect(
    () => () => {
      ballGeo.dispose();
      geo.dispose();
      trailMat.dispose();
    },
    [ballGeo, geo, trailMat],
  );

  useFrame((_, dt) => {
    const b = sim.ball;
    const m = ball.current;
    if (!m) return;
    m.position.copy(b.pos);
    if (!b.held) {
      // Fake spin from velocity (floats don't spin).
      const sp = b.special === "float" ? 0 : b.vel.length();
      spin.set(b.vel.z, 0, -b.vel.x).normalize();
      if (sp > 0.1) m.rotateOnWorldAxis(spin, (sp / R) * dt * 0.25);
    }
    if (shadow.current) {
      shadow.current.position.set(b.pos.x, 0.012, b.pos.z);
      const k = THREE.MathUtils.clamp(1 - b.pos.y / 7, 0.15, 1);
      shadow.current.scale.setScalar(0.12 + (1 - k) * 0.25);
      (shadow.current.material as THREE.MeshBasicMaterial).opacity = 0.45 * k;
    }
    // Trail for special balls
    const s = st.current;
    const on = b.inPlay && !b.held && !!b.special;
    if (on) {
      if (s.hit !== b.hitId) {
        s.hit = b.hitId;
        s.count = 0;
        trailMat.color.set(specialColor(b.special));
      }
      s.fade = 1;
      s.pts[s.head].copy(b.pos);
      s.head = (s.head + 1) % TRAIL;
      s.count = Math.min(TRAIL, s.count + 1);
    } else s.fade = Math.max(0, s.fade - dt * 3);
    const t = trail.current;
    if (!t) return;
    trailMat.opacity = 0.7 * s.fade;
    t.visible = s.fade > 0.01 && s.count > 1;
    for (let i = 0; i < TRAIL; i++) {
      if (i >= s.count) dummy.scale.setScalar(0);
      else {
        dummy.position.copy(s.pts[(s.head - 1 - i + TRAIL * 2) % TRAIL]);
        dummy.scale.setScalar(R * 0.95 * (1 - i / TRAIL));
      }
      dummy.updateMatrix();
      t.setMatrixAt(i, dummy.matrix);
    }
    t.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <mesh ref={ball} castShadow geometry={ballGeo}>
        <meshStandardMaterial vertexColors={!greybox} color={greybox ? "#b8b8b8" : "#ffffff"} roughness={0.55} key={greybox ? "g" : "t"} />
      </mesh>
      <mesh ref={shadow} rotation-x={-Math.PI / 2} renderOrder={2}>
        <circleGeometry args={[1, 24]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.4} depthWrite={false} />
      </mesh>
      <instancedMesh ref={trail} args={[geo, trailMat, TRAIL]} frustumCulled={false} visible={false} />
    </>
  );
}

/** Ring where the ball will land; lime when it's the player's ball. */
function LandingMarker({ sim }: { sim: VolleyballSim }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const r = ring.current;
    if (!r) return;
    const l = sim.landing;
    const b = sim.ball;
    const show = !!l && b.inPlay && !b.held && b.vel.y < 4;
    r.visible = show;
    if (!show || !l) return;
    r.position.set(l.x, 0.02, l.z);
    const mine = sim.receiver[sim.human.team] === sim.human && Math.sign(l.x) === sim.side(sim.human.team);
    const mat = r.material as THREE.MeshBasicMaterial;
    mat.color.set(mine ? "#c6ff3d" : "#ffffff");
    const t = performance.now() / 1000;
    mat.opacity = (mine ? 0.75 : 0.3) + Math.sin(t * 10) * 0.1;
    r.scale.setScalar(mine ? 1 + Math.sin(t * 8) * 0.06 : 0.8);
  });
  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false} renderOrder={3}>
      <ringGeometry args={[0.32, 0.42, 36]} />
      <meshBasicMaterial transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Where your wound-up hit / pass / serve would land: a target reticle on the floor. */
function AimMarker({ sim }: { sim: VolleyballSim }) {
  const g = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const dot = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const grp = g.current;
    if (!grp) return;
    const a = sim.aimPreview;
    grp.visible = !!a;
    if (!a) return;
    grp.position.set(a.pos.x, 0.025, a.pos.z);
    const c = a.net ? "#ff3b3b" : a.kind === "pass" ? "#c6ff3d" : "#ffd23f";
    const t = performance.now() / 1000;
    const charge = sim.humanCharge;
    for (const m of [ring.current, dot.current]) (m?.material as THREE.MeshBasicMaterial | undefined)?.color.set(c);
    ring.current?.scale.setScalar(0.75 + charge * 0.5 + Math.sin(t * 12) * 0.03);
    grp.rotation.y = t * 1.5;
  });
  return (
    <group ref={g} visible={false} renderOrder={4}>
      <mesh ref={ring} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.42, 0.5, 4, 1]} />
        <meshBasicMaterial transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={dot} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.09, 16]} />
        <meshBasicMaterial transparent opacity={0.9} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------- athletes
function VbAthleteView({ athlete, color }: { athlete: VAthlete; color: string }) {
  const body = useRef<RapierRigidBody>(null);
  const group = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const pose = useRef<AvatarPose>(athlete.pose);
  const h = athlete.character.appearance.height;
  const half = Math.max(0.4, (h - 0.6) / 2);
  const glow = useRef(0);
  const squeak = useMemo(() => new SqueakDetector(18, 0.7), []);

  useEffect(() => {
    athlete.body = body.current;
    return () => {
      athlete.body = null;
    };
  }, [athlete]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.set(athlete.pos.x, athlete.pos.y + athlete.airY, athlete.pos.z);
    g.rotation.y = athlete.yaw;
    squeak.update(athlete.pos, dt, athlete.airY < 0.05, 0.8);
    glow.current += ((athlete.highlight ? 1 : 0) - glow.current) * Math.min(1, dt * 12);
    const k = glow.current;
    if (marker.current) {
      marker.current.position.y = h + 0.35 + Math.sin(performance.now() / 300 + athlete.phase) * 0.03;
      const near = Math.hypot(athlete.pos.x - playerRuntime.position.x, athlete.pos.z - playerRuntime.position.z);
      (marker.current.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp((near - 2.2) / 2, 0, 1);
    }
    if (ring.current) {
      ring.current.visible = k > 0.02;
      ring.current.position.y = 0.02 - athlete.airY;
      (ring.current.material as THREE.MeshBasicMaterial).opacity = k * 0.8;
    }
  }, -24);

  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={athlete.pos.toArray()} userData={{ kind: "athlete" }}>
        <CapsuleCollider args={[half, 0.3]} position={[0, half + 0.3, 0]} collisionGroups={Groups.ai} />
      </RigidBody>
      <group ref={group}>
        <CharacterAvatar character={athlete.character} pose={pose} bib={color} />
        <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}>
          <ringGeometry args={[0.45, 0.58, 36]} />
          <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={marker} rotation-x={Math.PI}>
          <coneGeometry args={[0.09, 0.16, 3]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent />
        </mesh>
        <NameTag name={athlete.name} color={color} y={h + 0.66} />
      </group>
    </>
  );
}

/** Spike practice bullseye: a glowing ring on the far court that pulses and jumps when you hit it. */
function PracticeTarget({ sim }: { sim: VolleyballSim }) {
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const disc = useRef<THREE.MeshBasicMaterial>(null);
  const beam = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((state, dt) => {
    const t = sim.practiceTarget;
    const g = group.current;
    if (!g) return;
    t.pulse = Math.max(0, t.pulse - dt * 1.5);
    g.position.set(t.x, 0.012, t.z);
    const beat = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.04 + t.pulse * 0.6;
    g.scale.setScalar(t.r * beat);
    if (ring.current) ring.current.opacity = 0.85;
    if (beam.current) beam.current.opacity = 0.12 + Math.sin(state.clock.elapsedTime * 4) * 0.04 + t.pulse * 0.3;
    if (disc.current) disc.current.opacity = 0.18 + Math.sin(state.clock.elapsedTime * 4) * 0.06 + t.pulse * 0.4;
  });
  return (
    <group ref={group} rotation-x={0}>
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.86, 1, 48]} />
        <meshBasicMaterial ref={ring} color="#ffd23a" transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.001}>
        <ringGeometry args={[0.36, 0.46, 40]} />
        <meshBasicMaterial color="#ffd23a" transparent opacity={0.9} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position-y={0.9}>
        <cylinderGeometry args={[0.95, 1, 1.8, 32, 1, true]} />
        <meshBasicMaterial ref={beam} color="#ffc43a" transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.001}>
        <circleGeometry args={[0.86, 40]} />
        <meshBasicMaterial ref={disc} color="#ffb020" transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
