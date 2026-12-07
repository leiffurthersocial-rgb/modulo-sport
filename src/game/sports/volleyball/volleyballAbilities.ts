import type { BaseAbilityDef } from "../handball/handballAbilities";

/**
 * Volleyball signature abilities (one per character, roster: `abilities.volleyball`).
 * Effects are applied by VolleyballSim; tuning lives here.
 */
export type VolleyballAbilityId = "turbo" | "thunder" | "float" | "wall" | "dive" | "skyspike" | "magnet" | "perfectset" | "focus";

export interface VolleyballAbilityDef extends BaseAbilityDef {
  id: VolleyballAbilityId;
}

export const VOLLEYBALL_ABILITIES: Record<VolleyballAbilityId, VolleyballAbilityDef> = {
  turbo: {
    id: "turbo",
    name: "Turbo",
    glyph: "TU",
    tagline: "Get to every ball.",
    description: "5 s: +45% movement speed and much quicker acceleration, so you reach balls you never could.",
    cooldown: 18,
    kind: "timed",
    duration: 5,
    color: "#7dff6a",
  },
  thunder: {
    id: "thunder",
    name: "Thunder Spike",
    glyph: "TS",
    tagline: "Next hit breaks the sound barrier.",
    description: "Arms your next spike or serve: ~35% faster, can't be blocked, and receivers often shank it.",
    cooldown: 28,
    kind: "armed",
    duration: 14,
    color: "#ff6a2b",
  },
  float: {
    id: "float",
    name: "Knuckle Float",
    glyph: "KF",
    tagline: "Good luck reading that.",
    description: "Arms your next serve or attack: the ball wobbles side to side in flight and AI receivers misjudge it.",
    cooldown: 14,
    kind: "armed",
    duration: 14,
    color: "#4fd2ff",
  },
  wall: {
    id: "wall",
    name: "The Wall",
    glyph: "TW",
    tagline: "Nothing gets past.",
    description: "8 s: at the net your block covers a huge area — even without jumping — and blocked balls drop straight down on their side.",
    cooldown: 26,
    kind: "timed",
    duration: 8,
    color: "#ffb02e",
  },
  dive: {
    id: "dive",
    name: "Pancake Dive",
    glyph: "PD",
    tagline: "No ball hits the floor.",
    description: "Instant dash to where the ball will land on your side (or forward), with extended reach for the dig.",
    cooldown: 13,
    kind: "instant",
    duration: 0,
    color: "#b6f0ff",
  },
  skyspike: {
    id: "skyspike",
    name: "Sky Spike",
    glyph: "SS",
    tagline: "Fly above the block.",
    description: "Launches you into a huge, floaty jump with slow motion — spike from way above the net, and that spike can't be blocked.",
    cooldown: 24,
    kind: "timed",
    duration: 3,
    color: "#b89cff",
  },
  magnet: {
    id: "magnet",
    name: "Magnet Dig",
    glyph: "MD",
    tagline: "The ball finds your hands.",
    description: "6 s: balls near you bend into reach, your reach doubles and every pass you make is perfect.",
    cooldown: 22,
    kind: "timed",
    duration: 6,
    color: "#ff4fa0",
  },
  perfectset: {
    id: "perfectset",
    name: "Perfect Set",
    glyph: "PS",
    tagline: "Make everyone a star.",
    description: "8 s: your sets are perfect, and teammates you set spike with a Hot Hand (fast + unblockable). Sets to you are perfect too.",
    cooldown: 22,
    kind: "timed",
    duration: 8,
    color: "#ffd23f",
  },
  focus: {
    id: "focus",
    name: "Focus",
    glyph: "FO",
    tagline: "Everyone else slows down.",
    description: "4 s of bullet time: the world moves at a third of the speed, you don't.",
    cooldown: 32,
    kind: "timed",
    duration: 4,
    color: "#e9f4ff",
  },
};

export const VB_ABILITY_ORDER: VolleyballAbilityId[] = ["turbo", "thunder", "float", "wall", "dive", "skyspike", "magnet", "perfectset", "focus"];

export function volleyballAbilityFor(characterAbilities: Record<string, string> | undefined, fallbackIndex: number): VolleyballAbilityDef {
  const id = characterAbilities?.volleyball as VolleyballAbilityId | undefined;
  return VOLLEYBALL_ABILITIES[id && id in VOLLEYBALL_ABILITIES ? id : VB_ABILITY_ORDER[fallbackIndex % VB_ABILITY_ORDER.length]];
}
