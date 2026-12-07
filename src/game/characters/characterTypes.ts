/**
 * Character definitions are pure data. Add a new character by adding an
 * entry to `src/data/characters/roster.ts` — no gameplay code changes.
 */

/** 0–100. 50 is neutral; the game maps values to small gameplay multipliers. */
export interface CharacterAttributes {
  speed: number;
  shooting: number;
  passing: number;
  jumping: number;
  stamina: number;
  agility: number;
}

export interface CharacterAnimationMap {
  idle?: string;
  run?: string;
  sprint?: string;
  throw?: string;
  catch?: string;
  jump?: string;
  celebrate?: string;
  keeperReady?: string;
}

export interface CharacterModelSpec {
  /** Path to a GLB in /public, e.g. "/assets/models/characters/alex.glb". */
  url: string;
  scale?: number;
  yOffset?: number;
  /** Clip names inside the GLB mapped to game actions. */
  animations?: CharacterAnimationMap;
}

export interface CharacterAppearance {
  /** Shirt / main colour of the placeholder mannequin. */
  primaryColor: string;
  /** Shorts / accent colour. */
  secondaryColor: string;
  /** Body height in metres (affects mannequin scale and eye height). */
  height: number;
  build: "slim" | "regular" | "broad";
}

export interface CharacterDefinition {
  id: string;
  /** Display name — configurable. */
  name: string;
  /** Short tag shown on cards (e.g. initials). */
  tag: string;
  jerseyNumber: number;
  /** Free-text description, to be written from the real person's description. */
  description: string;
  appearance: CharacterAppearance;
  attributes: CharacterAttributes;
  /** Optional custom model. Without it a stylised mannequin is used. */
  model?: CharacterModelSpec;
  /** Marks greybox slots that still need real data. */
  placeholder: boolean;
}
