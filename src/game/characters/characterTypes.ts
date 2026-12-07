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
  walk?: string;
  run?: string;
  sprint?: string;
  throw?: string;
  catch?: string;
  jump?: string;
  celebrate?: string;
  keeperReady?: string;
  stagger?: string;
}

export interface CharacterModelSpec {
  /** Path to a GLB in /public, e.g. "/assets/models/characters/alex.glb". */
  url: string;
  scale?: number;
  yOffset?: number;
  /** Model's own standing height in metres; when set, it is scaled to `appearance.height`. */
  nativeHeight?: number;
  /** Extra yaw so the model faces -Z (the game's forward). Models facing +Z need Math.PI. */
  rotationY?: number;
  /** Material names to recolour: `primary` takes the team bib / primary colour, `secondary` the accent. */
  tint?: { primary?: string[]; secondary?: string[] };
  /** Ground speed (m/s) at which the run / sprint clips look right; playback rate is matched to it. */
  walkClipSpeed?: number;
  runClipSpeed?: number;
  sprintClipSpeed?: number;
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
  /** Signature ability per sport, e.g. `{ handball: "rocket" }`. */
  abilities?: Record<string, string>;
  /** Optional custom model. Without it a stylised mannequin is used. */
  model?: CharacterModelSpec;
  /** Marks greybox slots that still need real data. */
  placeholder: boolean;
}
