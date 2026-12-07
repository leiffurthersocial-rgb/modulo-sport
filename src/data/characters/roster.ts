import type { CharacterAttributes, CharacterDefinition } from "@/game/characters/characterTypes";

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

const slot = (
  index: number,
  primaryColor: string,
  secondaryColor: string,
  height = 1.75,
  build: "slim" | "regular" | "broad" = "regular",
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
    placeholder: true,
  };
};

export const roster: CharacterDefinition[] = [
  slot(1, "#c6ff3d", "#1d2024", 1.78),
  slot(2, "#f2f2ef", "#2c3036", 1.74, "slim"),
  slot(3, "#ff7a2f", "#1d2024", 1.81, "broad"),
  slot(4, "#58b7ff", "#22262b", 1.72),
  slot(5, "#b49cff", "#1d2024", 1.76, "slim"),
  slot(6, "#ffd04a", "#2c3036", 1.83, "broad"),
  slot(7, "#4fe3b0", "#1d2024", 1.7, "slim"),
  slot(8, "#ff5f7e", "#22262b", 1.79),
];

export const DEFAULT_CHARACTER_ID = roster[0].id;
