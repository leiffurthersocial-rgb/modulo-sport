import { roster, DEFAULT_CHARACTER_ID } from "@/data/characters/roster";
import type { CharacterAttributes, CharacterDefinition } from "./characterTypes";

const byId = new Map(roster.map((c) => [c.id, c]));

export const CharacterRegistry = {
  all(): CharacterDefinition[] {
    return roster;
  },
  get(id: string | null | undefined): CharacterDefinition {
    return (id && byId.get(id)) || byId.get(DEFAULT_CHARACTER_ID)!;
  },
  has(id: string): boolean {
    return byId.has(id);
  },
};

/**
 * Maps a 0–100 attribute to a multiplier centred on 1.0.
 * `spread` = 0.2 means 0 → 0.8×, 100 → 1.2×. Kept small so the game stays fair.
 */
export function attributeFactor(value: number, spread = 0.2): number {
  return 1 + ((Math.max(0, Math.min(100, value)) - 50) / 50) * spread;
}

export function attributeFactors(a: CharacterAttributes) {
  return {
    speed: attributeFactor(a.speed, 0.15),
    shooting: attributeFactor(a.shooting, 0.2),
    passing: attributeFactor(a.passing, 0.2),
    jumping: attributeFactor(a.jumping, 0.2),
    stamina: attributeFactor(a.stamina, 0.3),
    agility: attributeFactor(a.agility, 0.2),
  };
}
