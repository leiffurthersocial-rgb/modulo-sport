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
  /** Volleyball: overhead attack / serve. Falls back to `throw`. */
  spike?: string;
  /** Volleyball: overhead set. Falls back to `catch`. */
  set?: string;
  /** Volleyball: forearm pass. Falls back to `catch`. */
  bump?: string;
  /** Volleyball: block at the net. Falls back to `jump`. */
  block?: string;
  /** Boxing: lead-hand jab, rear cross, power hook. */
  jab?: string;
  cross?: string;
  hook?: string;
  /** Boxing: high guard (looping). */
  guard?: string;
  /** Boxing: hit reaction and knockdown. */
  hit?: string;
  ko?: string;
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
  /** Clip names mapped to game actions. */
  animations?: CharacterAnimationMap;
  /** Seconds to skip into a one-shot clip so its key moment lines up with the game event. */
  clipStart?: Partial<Record<keyof CharacterAnimationMap, number>>;
  /** Separate GLB holding the clips (shared by several bodies on the same rig). */
  animationsUrl?: string;
  /** Hip-height ratio body / animation rig: scales the hips translation keys. */
  hipsScale?: number;
  /** Optional meshes (hairstyles, beard…); only those listed in `appearance.hair` are shown. */
  variants?: string[];
  /** Painted-on sports kit: a mask (R shirt, G shorts, B 0.5 socks / 1 shoes) over `material`. */
  kit?: { material: string; mask: string };
  /** Material names tinted with `appearance.hairColor`. */
  hairMaterials?: string[];
  /** Typical skin colour of the body texture, the reference for `appearance.skin`. */
  skinReference?: string;
  /** Eye material whose iris is recoloured with `appearance.eyeColor`. */
  eyeMaterial?: string;
  /** Bone that accessories (glasses) attach to. */
  headBone?: string;
}

export interface CharacterAppearance {
  /** Shirt / main colour of the placeholder mannequin. */
  primaryColor: string;
  /** Shorts / accent colour. */
  secondaryColor: string;
  /** Body height in metres (affects mannequin scale and eye height). */
  height: number;
  build: "slim" | "regular" | "broad";
  /** Which optional meshes (hairstyle, beard) of the model to show. */
  hair?: string[];
  hairColor?: string;
  /** Skin colour (the body texture is recoloured towards it). */
  skin?: string;
  eyeColor?: string;
  glasses?: boolean;
  /** Extra width for muscular builds (1 = as `build` says). */
  bulk?: number;
  shoeColor?: string;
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
