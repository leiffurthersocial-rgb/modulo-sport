import * as THREE from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import type { AvatarPose } from "@/game/characters/CharacterAvatar";
import type { CharacterDefinition } from "@/game/characters/characterTypes";
import type { PlayerStats } from "@/stores/matchStore";
import type { AbilityState, FlightSpecial } from "./handballAbilities";

export type TeamId = 0 | 1;
export type Role = "field" | "keeper";

export type AIState = "idle" | "support" | "attack" | "defend" | "press" | "chase" | "receive" | "keeper" | "celebrate" | "hold";

export interface AIBrain {
  state: AIState;
  target: THREE.Vector3;
  decisionTimer: number;
  /** Delay before reacting to a new situation (difficulty). */
  reactTimer: number;
  stealCooldown: number;
  /** Already reacted to a defender pressing during this possession. */
  pressReacted?: boolean;
  /** Give-and-go: cutting toward goal for a return pass until this time. */
  cutUntil: number;
  /** Chosen attacking lane (z) while carrying the ball, null = not picked yet. */
  laneZ: number | null;
  /** Individual personality so AI players don't move identically. */
  personality: { aggression: number; width: number; depth: number; laziness: number; phase: number };
  /** Lateral slot index for formations. */
  slot: number;
  /** Keeper: currently tracking an incoming shot. */
  diving: boolean;
}

export interface Athlete {
  id: string;
  name: string;
  team: TeamId;
  role: Role;
  isHuman: boolean;
  character: CharacterDefinition;
  factors: { speed: number; shooting: number; passing: number; jumping: number; stamina: number; agility: number };
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pose: AvatarPose;
  body: RapierRigidBody | null;
  ai: AIBrain;
  /** Seconds holding the ball. */
  holdTime: number;
  /** Ground distance moved while holding without dribbling. */
  carryDistance: number;
  dribbling: boolean;
  hasDribbled: boolean;
  /** Can't catch again until this many seconds have passed. */
  catchCooldown: number;
  /** Last ball flight id this athlete already rolled a catch/save for. */
  rolledFlight: number;
  /** UI only: this teammate is who the human's pass would go to right now. */
  passPreview: boolean;
  /** Signature ability (null for keepers). */
  ability: AbilityState | null;
  /** Seconds knocked off balance (no control). */
  stun: number;
  /** Seconds of "Hot Hand" left (next shot deadly accurate). */
  hotHand: number;
  /** Seconds left "On Fire" (arcade streak: every shot is a hot shot). */
  onFire: number;
  /** AI dash time left (Blink). */
  burst: number;
  /** 1 → 0 flash when an ability fires (visuals). */
  abilityFlash: number;
  stats: PlayerStats;
}

export interface FlightInfo {
  id: number;
  kind: "shot" | "pass" | "loose";
  thrower: Athlete | null;
  /** Pass target (if a pass). */
  receiver: Athlete | null;
  speed: number;
  origin: THREE.Vector3;
  /** Goal targeted by a shot (team that DEFENDS it). */
  defendingTeam: TeamId | null;
  onTarget: boolean;
  startedAt: number;
  /** Ability flavour of this throw (trail colour, keeper penalty). */
  special?: FlightSpecial | null;
  /** Multiplier on the Magnus effect (Banana Curve). */
  magnusBoost?: number;
  /** Banana Curve: the z the shot was aimed at on the goal line; the sim bends it back there. */
  curveAimZ?: number;
  /** Goal-line x the curve aims at. */
  curveUntilX?: number;
}

export type SimEvent =
  | { type: "goal"; team: TeamId; scorer: Athlete | null; speed: number; point: THREE.Vector3 }
  | { type: "net"; goalTeam: TeamId; point: THREE.Vector3; velocity: THREE.Vector3 }
  | { type: "post"; point: THREE.Vector3 }
  | { type: "target"; index: number; hit: boolean };

export interface GoalPlacement {
  team: TeamId; // team defending this goal
  x: number; // goal line x
  dir: number; // +1 if the goal extends towards +x (outside the court)
}
