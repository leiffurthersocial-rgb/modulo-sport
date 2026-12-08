import type { CharacterAttributes, CharacterDefinition, CharacterModelSpec } from "@/game/characters/characterTypes";

/**
 * The class roster: names, heights, fixed attributes, colours, abilities and
 * looks are all editable here.
 */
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
  jab: "Punch_Jab",
  cross: "Punch_Cross",
  hook: "Melee_Hook",
  guard: "Idle_Shield_Loop",
  hit: "Hit_Head",
  ko: "Death01",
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
  skinReference: "#a97250",
  eyeMaterial: "MI_Eyes",
  headBone: "Head",
  variants: ["Hair_SimpleParted", "Hair_Buzzed", "Hair_Beard"],
  walkClipSpeed: 0.97,
  runClipSpeed: 5.36,
  sprintClipSpeed: 8.25,
  animations: ATHLETE_CLIPS,
  // Skip the wind-up so the arm whips through when the ball actually leaves.
  clipStart: { throw: 0.18, spike: 0.18, jab: 0.12, cross: 0.2 },
};

type Look = { hair: string[]; hairColor: string; skin: string; eyeColor: string; shoeColor: string; glasses?: boolean; bulk?: number };

// Palette for the looks below.
const SKIN = { white: "#e9c2a6", medium: "#d4a27f", tan: "#b87a4f", brown: "#6e4630" };
const HAIR = { blonde: "#d9b77a", brown: "#5b3b24", black: "#16110e" };
const EYES = { blue: "#4a86c8", brown: "#5a3418" };

type Stats = [speed: number, shooting: number, passing: number, jumping: number, stamina: number, agility: number];

/**
 * Hand-set attributes, balanced so every player adds up to 300 and nobody is
 * best at everything: each has two strengths and pays for them elsewhere.
 * 50 = average. Edit freely, but keep the totals equal.
 */
const statsOf = ([speed, shooting, passing, jumping, stamina, agility]: Stats): CharacterAttributes => ({ speed, shooting, passing, jumping, stamina, agility });

interface Student {
  name: string;
  heightCm: number;
  build: "slim" | "regular" | "broad";
  stats: Stats;
  primaryColor: string;
  secondaryColor: string;
  handball: string;
  volleyball: string;
  /** Shown on the character card. */
  description?: string;
  look: Look;
}

const STUDENTS: Student[] = [
  { name: "Robin", heightCm: 180, build: "slim", stats: [62, 42, 50, 44, 62, 40], primaryColor: "#c6ff3d", secondaryColor: "#1d2024", handball: "blink", volleyball: "dive", look: { hair: ["Hair_Buzzed"], hairColor: HAIR.blonde, skin: SKIN.white, eyeColor: EYES.brown, shoeColor: "#2b3038" } },
  { name: "Leif", heightCm: 179, build: "regular", stats: [56, 44, 54, 54, 54, 38], primaryColor: "#f2f2ef", secondaryColor: "#2c3036", handball: "turbo", volleyball: "turbo", look: { hair: ["Hair_Buzzed", "Proc_Fringe"], hairColor: HAIR.brown, skin: SKIN.white, eyeColor: EYES.blue, shoeColor: "#f2f2f2" } },
  { name: "Jovan", heightCm: 192, build: "regular", stats: [44, 56, 46, 66, 48, 40], primaryColor: "#ff7a2f", secondaryColor: "#1d2024", handball: "skyhook", volleyball: "wall", look: { hair: ["Hair_Buzzed", "Proc_Modcut"], hairColor: HAIR.brown, skin: SKIN.white, eyeColor: EYES.brown, shoeColor: "#d9452b" } },
  { name: "Lennard", heightCm: 175, build: "regular", stats: [44, 54, 60, 48, 40, 54], primaryColor: "#58b7ff", secondaryColor: "#22262b", handball: "curve", volleyball: "float", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.brown, skin: SKIN.white, eyeColor: EYES.brown, shoeColor: "#2b3038", glasses: true } },
  { name: "Till", heightCm: 179, build: "slim", stats: [58, 42, 62, 42, 58, 38], primaryColor: "#b49cff", secondaryColor: "#1d2024", handball: "playmaker", volleyball: "perfectset", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.blonde, skin: SKIN.white, eyeColor: EYES.blue, shoeColor: "#f2f2f2" } },
  { name: "Erim", heightCm: 173, build: "regular", stats: [46, 48, 56, 42, 44, 64], primaryColor: "#ffd04a", secondaryColor: "#2c3036", handball: "focus", volleyball: "focus", look: { hair: ["Hair_SimpleParted", "Hair_Beard"], hairColor: HAIR.black, skin: SKIN.medium, eyeColor: EYES.brown, shoeColor: "#3a6fd8" } },
  { name: "Leo", heightCm: 172, build: "broad", stats: [54, 64, 42, 58, 50, 32], primaryColor: "#4fe3b0", secondaryColor: "#1d2024", handball: "bulldozer", volleyball: "skyspike", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.brown, skin: SKIN.tan, eyeColor: EYES.brown, shoeColor: "#2b3038", bulk: 1.1 } },
  { name: "Tusya", heightCm: 178, build: "regular", stats: [48, 44, 56, 40, 54, 58], primaryColor: "#ff5f7e", secondaryColor: "#22262b", handball: "magnet", volleyball: "magnet", look: { hair: ["Hair_Buzzed"], hairColor: HAIR.black, skin: SKIN.brown, eyeColor: EYES.brown, shoeColor: "#f2f2f2" } },
];

export const roster: CharacterDefinition[] = STUDENTS.map((st, i) => {
  const l = st.look;
  return {
    id: st.name.toLowerCase(),
    name: st.name,
    tag: st.name.slice(0, 2).toUpperCase(),
    jerseyNumber: i + 1,
    description: st.description ?? "Description to be added.",
    appearance: {
      primaryColor: st.primaryColor,
      secondaryColor: st.secondaryColor,
      height: st.heightCm / 100,
      build: st.build,
      hair: l.hair,
      hairColor: l.hairColor,
      skin: l.skin,
      eyeColor: l.eyeColor,
      glasses: l.glasses,
      bulk: l.bulk,
      shoeColor: l.shoeColor,
    },
    attributes: statsOf(st.stats),
    abilities: { handball: st.handball, volleyball: st.volleyball },
    model: ATHLETE,
    // Real data, but the look still awaits a description.
    placeholder: false,
  };
});

export const DEFAULT_CHARACTER_ID = roster[0].id;
