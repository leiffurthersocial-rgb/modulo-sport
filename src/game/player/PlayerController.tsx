"use client";

import { getDebug } from "@/stores/debugStore";
import { useEffect, useMemo, useRef } from "react";
import { SqueakDetector } from "@/game/core/audio/squeaks";
import { useFrame, useThree } from "@react-three/fiber";
import { CapsuleCollider, RigidBody, useRapier, type RapierRigidBody } from "@react-three/rapier";
import type { Collider, KinematicCharacterController } from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { FirstPersonHands } from "./FirstPersonHands";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { Groups } from "@/game/core/physicsGroups";
import { getSettings } from "@/stores/settingsStore";
import { playerRuntime } from "./playerRuntime";
import { createMovementState, stepMovement, type MovementTuning } from "./playerMovement";

export interface PlayerControllerProps {
  spawn: [number, number, number];
  spawnYaw: number;
  /** Character body height in metres; eye height is derived from it. */
  bodyHeight: number;
  /** Attribute multipliers from the selected character. */
  factors: { speed: number; jumping: number; stamina: number; agility: number };
  jumpEnabled?: boolean;
  /** Jump take-off speed multiplier (volleyball jumps higher). */
  jumpScale?: number;
  /** Base gravity in m/s² (lower = more hang time). */
  gravity?: number;
}

const RADIUS = 0.32;

/**
 * First-person controller built on Rapier's kinematic character controller:
 * smooth acceleration, sprint with stamina, jumping, step/slope handling and
 * robust collision against walls, equipment, goals and other players.
 */
export function PlayerController({ spawn, spawnYaw, bodyHeight, factors, jumpEnabled = true, jumpScale = 1, gravity = 22 }: PlayerControllerProps) {
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<Collider | null>(null);
  const controller = useRef<KinematicCharacterController | null>(null);
  const { world, rapier } = useRapier();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const move = useRef(createMovementState());
  const pos = useRef(new THREE.Vector3(...spawn));
  const bob = useRef({ phase: 0, lastStepSign: 1, amp: 0 });
  const squeak = useMemo(() => new SqueakDetector(15, 1), []);
  const tmp = useRef({ desired: new THREE.Vector3(), euler: new THREE.Euler(0, 0, 0, "YXZ") });

  const capsuleHalf = Math.max(0.4, (bodyHeight - 2 * RADIUS) / 2);
  const eyeHeight = bodyHeight - 0.12;

  // Character controller lifecycle.
  useEffect(() => {
    const c = world.createCharacterController(0.02);
    c.enableAutostep(0.32, 0.25, false);
    c.enableSnapToGround(0.35);
    c.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    c.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    c.setSlideEnabled(true);
    c.setApplyImpulsesToDynamicBodies(false);
    controller.current = c;
    return () => {
      world.removeCharacterController(c);
      controller.current = null;
    };
  }, [world]);

  // Initial placement + teleport hook for sport modules.
  useEffect(() => {
    pos.current.set(...spawn);
    playerRuntime.position.copy(pos.current);
    playerRuntime.yaw = spawnYaw;
    playerRuntime.pitch = -0.05;
    playerRuntime.eyeHeight = eyeHeight;
    playerRuntime.radius = RADIUS;
    playerRuntime.stamina = 1;
    playerRuntime.frozen = false;
    playerRuntime.speedMultiplier = 1;
    playerRuntime.staminaFree = false;
    playerRuntime.launch = 0;
    playerRuntime.gravityScale = 1;
    playerRuntime.timeImmune = false;
    playerRuntime.dash.set(0, 0, 0);
    playerRuntime.velocity.set(0, 0, 0);
    move.current = createMovementState();
    playerRuntime.teleport = (p, yaw) => {
      pos.current.copy(p);
      playerRuntime.position.copy(p);
      playerRuntime.velocity.set(0, 0, 0);
      move.current.velocity.set(0, 0, 0);
      if (yaw !== undefined) playerRuntime.yaw = yaw;
      body.current?.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    };
    return () => {
      playerRuntime.teleport = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, rawDelta) => {
    const rb = body.current;
    const col = collider.current;
    const kcc = controller.current;
    const realDt = Math.min(rawDelta, 0.05);
    const fx = CameraEffects.offsets;
    const dt = playerRuntime.timeImmune ? realDt : realDt * CameraEffects.timeScale;
    const s = getSettings();

    // ---- Look (real time, never slowed)
    const look = InputManager.consumeLook();
    playerRuntime.yaw += look.yaw;
    playerRuntime.pitch = THREE.MathUtils.clamp(playerRuntime.pitch + look.pitch, -1.45, 1.45);

    if (rb && col && kcc && dt > 0) {
      // ---- Movement intent
      const input = InputManager.getMove();
      const touchSprint = InputManager.touchMode && InputManager.getTouchMoveMagnitude() > 0.93;
      const wantsSprint = (InputManager.isDown("sprint") || touchSprint) && input.y > 0.2;
      const tuning: MovementTuning = {
        walkSpeed: 4.3 * factors.speed,
        sprintSpeed: 7.0 * factors.speed,
        acceleration: 32 * factors.agility * Math.max(1, playerRuntime.speedMultiplier),
        deceleration: 26 * factors.agility,
        airControl: 0.35,
        gravity: gravity * playerRuntime.gravityScale,
        jumpSpeed: jumpEnabled ? 5.6 * jumpScale * Math.sqrt(factors.jumping) : 0,
        staminaDrain: 0.2 / factors.stamina,
        staminaRegen: 0.14 * factors.stamina,
      };
      const frozen = playerRuntime.frozen;
      const jump = !frozen && InputManager.wasPressed("jump");
      const state = move.current;
      stepMovement(
        state,
        tuning,
        {
          x: frozen ? 0 : input.x,
          y: frozen ? 0 : input.y,
          sprint: wantsSprint && !frozen,
          jump,
          yaw: playerRuntime.yaw,
          speedMultiplier: playerRuntime.speedMultiplier,
        },
        dt,
      );

      // ---- Ability overrides: launches and dashes
      if (playerRuntime.launch > 0) {
        state.velocity.y = playerRuntime.launch;
        state.grounded = false;
        playerRuntime.launch = 0;
      }
      const dash = playerRuntime.dash;
      if (dash.y > 0) {
        state.velocity.x = dash.x;
        state.velocity.z = dash.z;
        dash.y = Math.max(0, dash.y - dt);
      }

      // ---- Collide & slide
      const desired = tmp.current.desired.copy(state.velocity).multiplyScalar(dt);
      kcc.computeColliderMovement(col, desired, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC | rapier.QueryFilterFlags.EXCLUDE_SENSORS);
      const m = kcc.computedMovement();
      const wasGrounded = state.grounded;
      state.grounded = kcc.computedGrounded();
      // Kill velocity components that were blocked (no speed build-up against walls).
      if (Math.abs(m.x - desired.x) > 1e-4) state.velocity.x = m.x / dt;
      if (Math.abs(m.z - desired.z) > 1e-4) state.velocity.z = m.z / dt;
      if (state.velocity.y > 0 && m.y < desired.y - 1e-4) state.velocity.y = 0; // head bump
      if (state.grounded && state.velocity.y < 0) state.velocity.y = -0.5;

      const before = pos.current.clone();
      pos.current.set(pos.current.x + m.x, pos.current.y + m.y, pos.current.z + m.z);
      // Safety: never fall through the floor.
      if (pos.current.y < -0.5) pos.current.y = 0.05;
      rb.setNextKinematicTranslation(pos.current);

      // Landing feedback
      if (!wasGrounded && state.grounded && state.lastFallSpeed < -4) {
        AudioManager.footstep(pos.current, 0.9);
        CameraEffects.impulse(Math.min(0.35, -state.lastFallSpeed * 0.035));
      }

      // ---- Runtime export
      const horiz = Math.hypot(pos.current.x - before.x, pos.current.z - before.z);
      if (state.grounded) playerRuntime.odometer += horiz;
      playerRuntime.airTime = state.grounded ? 0 : playerRuntime.airTime + dt;
      playerRuntime.position.copy(pos.current);
      playerRuntime.velocity.copy(state.velocity);
      playerRuntime.grounded = state.grounded;
      playerRuntime.sprinting = state.sprinting;
      if (getDebug().infiniteStamina || playerRuntime.staminaFree) state.stamina = 1;
      playerRuntime.stamina = state.stamina;

      squeak.update(pos.current, dt, state.grounded, 1);

      // ---- Head bob + footsteps
      const speed = Math.hypot(state.velocity.x, state.velocity.z);
      const b = bob.current;
      if (state.grounded && speed > 0.6) {
        b.phase += dt * (5.2 + speed * 1.15);
        b.amp = THREE.MathUtils.lerp(b.amp, Math.min(1, speed / 7), 1 - Math.exp(-dt * 8));
        const sign = Math.sign(Math.sin(b.phase));
        if (sign !== b.lastStepSign) {
          b.lastStepSign = sign;
          AudioManager.footstep(pos.current, 0.25 + Math.min(0.5, speed * 0.07));
        }
      } else {
        b.amp = THREE.MathUtils.lerp(b.amp, 0, 1 - Math.exp(-dt * 6));
      }
    }

    // ---- Camera
    const b = bob.current;
    const bobOn = s.headBob && !s.reducedMotion;
    const bobY = bobOn ? Math.abs(Math.sin(b.phase)) * 0.035 * b.amp - 0.017 * b.amp : 0;
    const bobX = bobOn ? Math.cos(b.phase) * 0.018 * b.amp : 0;
    camera.position.set(
      pos.current.x + Math.cos(playerRuntime.yaw) * bobX,
      pos.current.y + eyeHeight + bobY,
      pos.current.z - Math.sin(playerRuntime.yaw) * bobX,
    );
    tmp.current.euler.set(playerRuntime.pitch + fx.pitch, playerRuntime.yaw + fx.yaw, fx.roll, "YXZ");
    camera.quaternion.setFromEuler(tmp.current.euler);
    const sprintFov = playerRuntime.sprinting && !s.reducedMotion ? 6 : 0;
    const targetFov = s.fov + sprintFov + fx.fov;
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-realDt * 8));
      camera.updateProjectionMatrix();
    }
  }, -30);

  return (
    <>
    <FirstPersonHands />
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={spawn} enabledRotations={[false, false, false]}>
      <CapsuleCollider
        args={[capsuleHalf, RADIUS]}
        position={[0, capsuleHalf + RADIUS, 0]}
        collisionGroups={Groups.player}
        friction={0.2}
        restitution={0.3}
        ref={(c) => {
          collider.current = c as unknown as Collider | null;
          if (c) playerRuntime.colliderHandle = (c as unknown as Collider).handle;
        }}
      />
    </RigidBody>
    </>
  );
}
