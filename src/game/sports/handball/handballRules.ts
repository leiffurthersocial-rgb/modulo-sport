/**
 * Handball rules configuration. Gameplay systems read these values; nothing
 * about the rules is hardcoded into rendering components.
 */

export type CarryRule = "casual" | "off";
export type Difficulty = "easy" | "normal" | "hard";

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
   * off:    no carry restrictions (free play / training).
   */
  carryRule: CarryRule;
  /** Field players may not stand in the goal area with the ball / when shooting from the ground. */
  goalAreaRule: boolean;
  /**
   * "goal-line": only the end lines are out (goal throw, or a throw-in from the
   * corner when a defender put it out); the side walls are in play.
   * "walls": nothing is out.
   */
  outOfBounds: "goal-line" | "walls";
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
  goalAreaRule: true,
  outOfBounds: "goal-line",
  throwOffDelay: 2.2,
  goal: SCHOOL_GOAL,
};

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
    reaction: 0.55, aimError: 0.05, passError: 0.45, speedFactor: 0.78, stealChance: 0.12,
    catchChance: 0.78, keeperReach: 0.95, keeperReaction: 0.32, keeperSave: 0.45, decisionInterval: 0.75,
  },
  normal: {
    reaction: 0.35, aimError: 0.035, passError: 0.28, speedFactor: 0.9, stealChance: 0.2,
    catchChance: 0.88, keeperReach: 1.1, keeperReaction: 0.22, keeperSave: 0.6, decisionInterval: 0.5,
  },
  hard: {
    reaction: 0.2, aimError: 0.024, passError: 0.15, speedFactor: 1.0, stealChance: 0.3,
    catchChance: 0.95, keeperReach: 1.25, keeperReaction: 0.14, keeperSave: 0.72, decisionInterval: 0.32,
  },
};
