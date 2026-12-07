import type { CharacterAttributes, CharacterDefinition, CharacterModelSpec } from "@/game/characters/characterTypes";

/**
 * The class roster. Attributes come from the fitness test results below;
 * names, colours, abilities and looks are all editable here.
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
  skinReference: "#a97250",
  eyeMaterial: "MI_Eyes",
  headBone: "Head",
  variants: ["Hair_SimpleParted", "Hair_Buzzed", "Hair_Beard"],
  walkClipSpeed: 0.97,
  runClipSpeed: 5.36,
  sprintClipSpeed: 8.25,
  animations: ATHLETE_CLIPS,
  // Skip the wind-up so the arm whips through when the ball actually leaves.
  clipStart: { throw: 0.18, spike: 0.18 },
};

type Look = { hair: string[]; hairColor: string; skin: string; eyeColor: string; shoeColor: string; glasses?: boolean; bulk?: number };

// Palette for the looks below.
const SKIN = { white: "#e9c2a6", medium: "#d4a27f", tan: "#b87a4f", brown: "#6e4630" };
const HAIR = { blonde: "#d9b77a", brown: "#5b3b24", black: "#16110e" };
const EYES = { blue: "#4a86c8", brown: "#5a3418" };

/**
 * Class fitness test results (Cooper 12-min run, standing broad jump, max pull-ups).
 * Attributes are derived from these by `fromTests`; tweak the formulas there,
 * not the numbers here. `pullUps: null` = not measured (the class median is used).
 */
interface FitnessTests {
  heightCm: number;
  weightKg: number;
  cooperM: number;
  broadJumpCm: number;
  pullUps: number | null;
}

const clampAttr = (v: number) => Math.round(Math.min(85, Math.max(25, v)));

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * 50 = class average-ish. Endurance (Cooper) drives stamina and some speed,
 * the broad jump drives jumping, speed and agility, upper-body strength
 * (pull-ups, a little body weight) drives throwing / hitting power, and a
 * heavier frame costs some agility. Passing has no test, so it stays neutral.
 */
function fromTests(t: FitnessTests, classPullUps: number): { attributes: CharacterAttributes; build: "slim" | "regular" | "broad" } {
  const pull = t.pullUps ?? classPullUps;
  const bmi = t.weightKg / (t.heightCm / 100) ** 2;
  return {
    attributes: {
      speed: clampAttr(50 + (t.cooperM - 2650) / 25 + (t.broadJumpCm - 245) * 0.3),
      shooting: clampAttr(40 + pull * 1.5 + (t.weightKg - 65) * 0.5),
      passing: 50,
      jumping: clampAttr(50 + (t.broadJumpCm - 245) * 0.7),
      stamina: clampAttr(50 + (t.cooperM - 2650) / 15),
      agility: clampAttr(50 + (t.broadJumpCm - 245) * 0.3 - (t.weightKg - 65) * 0.6),
    },
    build: bmi < 19.5 ? "slim" : bmi > 23.5 ? "broad" : "regular",
  };
}

interface Student {
  name: string;
  tests: FitnessTests | null;
  primaryColor: string;
  secondaryColor: string;
  handball: string;
  volleyball: string;
  /** Shown on the character card. */
  description?: string;
  look: Look;
}

const STUDENTS: Student[] = [
  { name: "Robin", tests: { heightCm: 180, weightKg: 60, cooperM: 2950, broadJumpCm: 220, pullUps: 5 }, primaryColor: "#c6ff3d", secondaryColor: "#1d2024", handball: "blink", volleyball: "dive", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.blonde, skin: SKIN.white, eyeColor: EYES.brown, shoeColor: "#2b3038" } },
  { name: "Leif", tests: { heightCm: 179, weightKg: 67, cooperM: 2850, broadJumpCm: 257, pullUps: 21 }, primaryColor: "#f2f2ef", secondaryColor: "#2c3036", handball: "rocket", volleyball: "thunder", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.brown, skin: SKIN.white, eyeColor: EYES.blue, shoeColor: "#f2f2f2" } },
  { name: "Jovan", tests: { heightCm: 192, weightKg: 81, cooperM: 2700, broadJumpCm: 281, pullUps: 13 }, primaryColor: "#ff7a2f", secondaryColor: "#1d2024", handball: "skyhook", volleyball: "wall", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.brown, skin: SKIN.white, eyeColor: EYES.brown, shoeColor: "#d9452b" } },
  { name: "Lennard", tests: { heightCm: 175, weightKg: 60, cooperM: 2250, broadJumpCm: 240, pullUps: 21 }, primaryColor: "#58b7ff", secondaryColor: "#22262b", handball: "curve", volleyball: "float", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.brown, skin: SKIN.white, eyeColor: EYES.brown, shoeColor: "#2b3038", glasses: true } },
  { name: "Till", tests: { heightCm: 179, weightKg: 60, cooperM: 2900, broadJumpCm: 225, pullUps: 10 }, primaryColor: "#b49cff", secondaryColor: "#1d2024", handball: "playmaker", volleyball: "perfectset", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.blonde, skin: SKIN.white, eyeColor: EYES.blue, shoeColor: "#f2f2f2" } },
  { name: "Erim", tests: { heightCm: 173, weightKg: 64, cooperM: 2200, broadJumpCm: 210, pullUps: 5 }, primaryColor: "#ffd04a", secondaryColor: "#2c3036", handball: "focus", volleyball: "focus", look: { hair: ["Hair_SimpleParted", "Hair_Beard"], hairColor: HAIR.black, skin: SKIN.medium, eyeColor: EYES.brown, shoeColor: "#3a6fd8" } },
  { name: "Leo", tests: { heightCm: 172, weightKg: 73, cooperM: 2850, broadJumpCm: 274, pullUps: null }, primaryColor: "#4fe3b0", secondaryColor: "#1d2024", handball: "bulldozer", volleyball: "skyspike", look: { hair: ["Hair_SimpleParted"], hairColor: HAIR.brown, skin: SKIN.tan, eyeColor: EYES.brown, shoeColor: "#2b3038", bulk: 1.1 } },
  // No test results yet: neutral attributes until they come in.
  { name: "Tusya", tests: null, primaryColor: "#ff5f7e", secondaryColor: "#22262b", handball: "magnet", volleyball: "magnet", look: { hair: ["Hair_Buzzed"], hairColor: HAIR.black, skin: SKIN.brown, eyeColor: EYES.brown, shoeColor: "#f2f2f2" } },
];

const CLASS_PULL_UPS = median(STUDENTS.flatMap((s) => (s.tests?.pullUps != null ? [s.tests.pullUps] : [])));

export const roster: CharacterDefinition[] = STUDENTS.map((st, i) => {
  const derived = st.tests ? fromTests(st.tests, CLASS_PULL_UPS) : { attributes: { ...NEUTRAL }, build: "regular" as const };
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
      height: st.tests ? st.tests.heightCm / 100 : 1.78,
      build: derived.build,
      hair: l.hair,
      hairColor: l.hairColor,
      skin: l.skin,
      eyeColor: l.eyeColor,
      glasses: l.glasses,
      bulk: l.bulk,
      shoeColor: l.shoeColor,
    },
    attributes: derived.attributes,
    abilities: { handball: st.handball, volleyball: st.volleyball },
    model: ATHLETE,
    // Real data, but the look still awaits a description.
    placeholder: false,
  };
});

export const DEFAULT_CHARACTER_ID = roster[0].id;
