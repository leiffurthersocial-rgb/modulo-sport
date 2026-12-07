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

const ATHLETE_CLIPS: CharacterModelSpec["animations"] = {
  idle: "Idle_Loop",
  walk: "Walk_Loop",
  run: "Jog_Fwd_Loop",
  sprint: "Sprint_Loop",
  throw: "OverhandThrow",
  catch: "Pistol_Aim_Neutral",
  jump: "Jump_Loop",
  celebrate: "Yes",
  keeperReady: "Sword_Idle",
  stagger: "Hit_Knockback",
  spike: "OverhandThrow",
  set: "Pistol_Aim_Up",
  bump: "Pistol_Aim_Down",
  block: "Pistol_Aim_Up",
};

/**
 * Shared neutral body: the male Quaternius "Universal Base Characters" body (CC0) with a
 * painted-on sports kit, animated with the Universal Animation Library 1 + 2
 * clips (same rig). Deliberately NOT a likeness of anyone; real classmates
 * can get their own GLB later by giving a slot its own `model`.
 * Built by tools/build-athletes.mjs from assets-src/.
 */
export const ATHLETE: CharacterModelSpec = {
  url: "/assets/models/characters/athlete_m.glb",
  animationsUrl: "/assets/models/characters/athlete_anims.glb",
  nativeHeight: 1.81,
  // Hips height of the body vs. the UAL mannequin the clips were authored on.
  hipsScale: 0.949 / 0.917,
  rotationY: Math.PI,
  kit: { material: "MI_Superhero_Male", mask: "/assets/models/characters/athlete_m_kit.png" },
  hairMaterials: ["MI_Hair_1"],
  variants: ["Hair_SimpleParted", "Hair_Buzzed", "Hair_Beard"],
  walkClipSpeed: 0.97,
  runClipSpeed: 5.36,
  sprintClipSpeed: 8.25,
  animations: ATHLETE_CLIPS,
  // Skip the wind-up so the arm whips through when the ball actually leaves.
  clipStart: { throw: 0.18, spike: 0.18 },
};

type Look = { hair: string[]; hairColor: string; skinTone: number; shoeColor: string };

const slot = (
  index: number,
  primaryColor: string,
  secondaryColor: string,
  height: number,
  build: "slim" | "regular" | "broad",
  handballAbility: string,
  volleyballAbility: string,
  look: Look,
): CharacterDefinition => {
  const n = String(index).padStart(2, "0");
  return {
    id: `slot-${n}`,
    name: `Player ${n}`,
    tag: `P${n}`,
    jerseyNumber: index,
    description: "Placeholder slot — description to be added.",
    appearance: { primaryColor, secondaryColor, height, build, hair: look.hair, hairColor: look.hairColor, skinTone: look.skinTone, shoeColor: look.shoeColor },
    attributes: { ...NEUTRAL },
    // Placeholder abilities — see src/game/sports/handball/handballAbilities.ts for the list.
    abilities: { handball: handballAbility, volleyball: volleyballAbility },
    model: ATHLETE,
    placeholder: true,
  };
};

export const roster: CharacterDefinition[] = [
  slot(1, "#c6ff3d", "#1d2024", 1.78, "regular", "rocket", "thunder", { hair: ["Hair_SimpleParted"], hairColor: "#2a1d14", skinTone: 1, shoeColor: "#2b3038" }),
  slot(2, "#f2f2ef", "#2c3036", 1.74, "slim", "curve", "float", { hair: ["Hair_Buzzed", "Hair_Beard"], hairColor: "#3b2a1c", skinTone: 1.12, shoeColor: "#f2f2f2" }),
  slot(3, "#ff7a2f", "#1d2024", 1.81, "broad", "bulldozer", "wall", { hair: ["Hair_Beard"], hairColor: "#1a1410", skinTone: 0.62, shoeColor: "#d9452b" }),
  slot(4, "#58b7ff", "#22262b", 1.72, "regular", "blink", "dive", { hair: ["Hair_Buzzed"], hairColor: "#141010", skinTone: 0.8, shoeColor: "#2b3038" }),
  slot(5, "#b49cff", "#1d2024", 1.76, "slim", "skyhook", "skyspike", { hair: ["Hair_SimpleParted", "Hair_Beard"], hairColor: "#1c1612", skinTone: 0.55, shoeColor: "#f2f2f2" }),
  slot(6, "#ffd04a", "#2c3036", 1.83, "broad", "magnet", "magnet", { hair: ["Hair_Buzzed"], hairColor: "#6b4a2c", skinTone: 1.15, shoeColor: "#3a6fd8" }),
  slot(7, "#4fe3b0", "#1d2024", 1.7, "slim", "playmaker", "perfectset", { hair: ["Hair_SimpleParted"], hairColor: "#7a3b22", skinTone: 1.05, shoeColor: "#2b3038" }),
  slot(8, "#ff5f7e", "#22262b", 1.79, "regular", "focus", "focus", { hair: ["Hair_SimpleParted", "Hair_Beard"], hairColor: "#a87b4f", skinTone: 0.9, shoeColor: "#f2f2f2" }),
];

export const DEFAULT_CHARACTER_ID = roster[0].id;
