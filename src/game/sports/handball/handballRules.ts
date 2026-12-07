/**
 * Handball rules configuration. Gameplay systems read these values; nothing
 * about the rules is hardcoded into rendering components.
 */

export type CarryRule = "casual" | "school" | "off";
export type Difficulty = "easy" | "normal" | "hard";
export type RulesPreset = "casual" | "school";

export interface HandballGoalSpec {
  width: number;
  height: number;
  depth: number;
  postSize: number;
}

export interface HandballRules {
  /** Seconds. 0 = no timer (free play). */
  matchDuration: number;
  /** Outfield players per team (goalkeepers are extra). */
  teamSize: number;
  goalkeepers: boolean;
  /**
   * casual: the ball is dribbled automatically while moving.
   * school: max steps / max hold time without dribbling (press dribble).
   * off:    no carry restrictions (free play / training).
   */
  carryRule: CarryRule;
  maxSteps: number;
  maxHoldSeconds: number;
  /** Distance that counts as one step while holding the ball. */
  stepLength: number;
  /** Field players may not stand in the goal area with the ball / when shooting from the ground. */
  goalAreaRule: boolean;
  /** "lines": ball leaving the court = possession change. "walls": walls are in play. */
  outOfBounds: "lines" | "walls";
  /** Seconds of countdown before throw-off. */
  throwOffDelay: number;
  goal: HandballGoalSpec;
}

export const SCHOOL_GOAL: HandballGoalSpec = { width: 2.4, height: 1.7, depth: 0.9, postSize: 0.07 };

export const defaultHandballRules: HandballRules = {
  matchDuration: 180,
  teamSize: 3,
  goalkeepers: true,
  carryRule: "casual",
  maxSteps: 3,
  maxHoldSeconds: 3,
  stepLength: 0.95,
  goalAreaRule: true,
  outOfBounds: "lines",
  throwOffDelay: 2.2,
  goal: SCHOOL_GOAL,
};

export function rulesForPreset(preset: RulesPreset, base: HandballRules = defaultHandballRules): HandballRules {
  if (preset === "school") {
    return { ...base, carryRule: "school", goalAreaRule: true, outOfBounds: "lines" };
  }
  return { ...base, carryRule: "casual", goalAreaRule: true, outOfBounds: "lines" };
}

/** AI tuning per difficulty. Kept separate from the AI logic. */
export interface AISkill {
  reaction: number; // seconds before reacting to a new situation
  aimError: number; // radians of random aim error on shots
  passError: number; // metres of random error on pass targets
  speedFactor: number; // multiplier on movement speed
  stealChance: number; // per attempt
  catchChance: number; // base catch probability
  keeperReach: number; // metres
  keeperReaction: number; // seconds
  keeperSave: number; // base save probability when in reach
  decisionInterval: number; // seconds between decisions
}

export const AI_SKILL: Record<Difficulty, AISkill> = {
  easy: {
    reaction: 0.55, aimError: 0.12, passError: 1.1, speedFactor: 0.78, stealChance: 0.12,
    catchChance: 0.78, keeperReach: 0.95, keeperReaction: 0.32, keeperSave: 0.45, decisionInterval: 0.75,
  },
  normal: {
    reaction: 0.35, aimError: 0.075, passError: 0.6, speedFactor: 0.9, stealChance: 0.2,
    catchChance: 0.88, keeperReach: 1.1, keeperReaction: 0.22, keeperSave: 0.6, decisionInterval: 0.5,
  },
  hard: {
    reaction: 0.2, aimError: 0.045, passError: 0.3, speedFactor: 1.0, stealChance: 0.3,
    catchChance: 0.95, keeperReach: 1.25, keeperReaction: 0.14, keeperSave: 0.72, decisionInterval: 0.32,
  },
};
