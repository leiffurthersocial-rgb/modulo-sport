import type { CharacterAttributes, CharacterDefinition, CharacterModelSpec } from "@/game/characters/characterTypes";

/**
 * Placeholder roster. Each slot will later represent a real classmate.
 * Names, descriptions, colours, attributes and models are all editable here.
 * Attributes are deliberately neutral (50) until real profiles are provided.
 */
const NEUTRAL: CharacterAttributes = {
  speed: 50,
  shooting: 50,
  passing: 50,
  jumping: 50,
  stamina: 50,
  agility: 50,
};

/**
 * Shared neutral body: the Quaternius "Universal Animation Library" mannequin
 * (CC0). Deliberately NOT a likeness of anyone — real classmates get their own
 * GLB later by giving a slot its own `model`.
 */
export const MANNEQUIN_MODEL: CharacterModelSpec = {
  url: "/assets/models/characters/ual_mannequin.glb",
  nativeHeight: 1.83,
  rotationY: Math.PI,
  tint: { primary: ["M_Main"], secondary: ["M_Joints"] },
  // Measured from the root-motion version of the clips.
  walkClipSpeed: 0.97,
  runClipSpeed: 5.36,
  sprintClipSpeed: 8.25,
  animations: {
    idle: "Idle_Loop",
    walk: "Walk_Loop",
    run: "Jog_Fwd_Loop",
    sprint: "Sprint_Loop",
    throw: "Spell_Simple_Shoot",
    catch: "Pistol_Aim_Neutral",
    jump: "Jump_Loop",
    celebrate: "Dance_Loop",
    keeperReady: "Sword_Idle",
    stagger: "Hit_Chest",
  },
};

const slot = (
  index: number,
  primaryColor: string,
  secondaryColor: string,
  height: number,
  build: "slim" | "regular" | "broad",
  handballAbility: string,
  volleyballAbility: string,
): CharacterDefinition => {
  const n = String(index).padStart(2, "0");
  return {
    id: `slot-${n}`,
    name: `Player ${n}`,
    tag: `P${n}`,
    jerseyNumber: index,
    description: "Placeholder slot — description to be added.",
    appearance: { primaryColor, secondaryColor, height, build },
    attributes: { ...NEUTRAL },
    // Placeholder abilities — see src/game/sports/handball/handballAbilities.ts for the list.
    abilities: { handball: handballAbility, volleyball: volleyballAbility },
    model: MANNEQUIN_MODEL,
    placeholder: true,
  };
};

export const roster: CharacterDefinition[] = [
  slot(1, "#c6ff3d", "#1d2024", 1.78, "regular", "rocket", "thunder"),
  slot(2, "#f2f2ef", "#2c3036", 1.74, "slim", "curve", "float"),
  slot(3, "#ff7a2f", "#1d2024", 1.81, "broad", "bulldozer", "wall"),
  slot(4, "#58b7ff", "#22262b", 1.72, "regular", "blink", "dive"),
  slot(5, "#b49cff", "#1d2024", 1.76, "slim", "skyhook", "skyspike"),
  slot(6, "#ffd04a", "#2c3036", 1.83, "broad", "magnet", "magnet"),
  slot(7, "#4fe3b0", "#1d2024", 1.7, "slim", "playmaker", "perfectset"),
  slot(8, "#ff5f7e", "#22262b", 1.79, "regular", "focus", "focus"),
];

export const DEFAULT_CHARACTER_ID = roster[0].id;
