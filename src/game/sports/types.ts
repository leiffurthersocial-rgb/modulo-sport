/**
 * Shared sport-module contracts.
 *
 * A sport module is split in two:
 *  1. A *definition* (pure data + pure functions, no React / Three imports) that
 *     menus, the floor-marking renderer and the rules engine can read cheaply.
 *  2. A lazily-loaded *game component* registered in `registry/gameComponents.ts`.
 *
 * Nothing here assumes a particular ball, scoring system, court size or set of
 * player roles: each sport describes its own.
 */

export type SportId = "handball" | "volleyball" | "basketball" | "football";

export type SportStatus = "playable" | "coming-soon";

/** 2D point on the floor plane: [x, z]. */
export type Vec2 = [number, number];

export type MarkingPrimitive =
  | { type: "line"; a: Vec2; b: Vec2 }
  | { type: "dashedLine"; a: Vec2; b: Vec2; dash: number; gap: number }
  /** Angles in radians, measured in the xz-plane from +x towards +z. */
  | { type: "arc"; c: Vec2; r: number; start: number; end: number }
  | { type: "dashedArc"; c: Vec2; r: number; start: number; end: number; dash: number; gap: number }
  | { type: "dot"; c: Vec2; r: number };

export interface CourtLayout {
  /** Playing area size (x = length, z = width). */
  length: number;
  width: number;
  /** Lines are clipped to this rectangle (half extents around the origin). */
  clip: { halfX: number; halfZ: number };
  markings: MarkingPrimitive[];
}

export interface HallDimensions {
  length: number;
  width: number;
  height: number;
}

export interface BallSpec {
  radius: number;
  /** kg */
  mass: number;
  restitution: number;
  friction: number;
  linearDamping: number;
  angularDamping: number;
  /** Magnus-effect coefficient (0 disables spin curve). */
  magnus: number;
  /** Visual colours of the placeholder ball. */
  colors: [string, string];
}

export interface GameModeDefinition {
  id: string;
  name: string;
  tagline: string;
  description: string;
  status: SportStatus;
  /** Options shown in the match setup screen. */
  options: {
    teamSize: boolean;
    duration: boolean;
    difficulty: boolean;
    rulesPreset: boolean;
    /** Volleyball-style "points to win" selector. */
    points?: boolean;
  };
  /** Short explanation shown under the setup options. */
  setupNote?: string;
}

export interface ControlHint {
  action: string;
  keyboard: string;
  touch: string;
}

export interface TeamSizeRange {
  min: number;
  max: number;
  default: number;
  /** Real-world team size, for reference / future modes. */
  official: number;
}

export interface SportDefinition<Rules = unknown> {
  id: SportId;
  name: string;
  tagline: string;
  description: string;
  status: SportStatus;
  /** Short label used on the floor-marking legend and cards. */
  short: string;
  players: TeamSizeRange;
  roles: string[];
  ball: BallSpec;
  /** Court layout derived from the hall size (school gyms vary). */
  court(hall: HallDimensions): CourtLayout;
  modes: GameModeDefinition[];
  defaultRules: Rules;
  controls: ControlHint[];
}
