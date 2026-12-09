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
 * `spread` = 0.3 means 0 → 0.7×, 100 → 1.3×. The roster sits between ~32 and
 * ~78, so real characters differ noticeably without anyone being broken.
 */
export function attributeFactor(value: number, spread = 0.2): number {
  return 1 + ((Math.max(0, Math.min(100, value)) - 50) / 50) * spread;
}

/**
 * Inaccuracy multiplier from a skill factor: 1 at average, ~1.8× at 0,
 * ~0.4× at 100. Used for shot wobble and pass error.
 */
export function errorScale(factor: number): number {
  return (2 - factor) * (2 - factor);
}

export function attributeFactors(a: CharacterAttributes, passive?: { stamina: number; jumping: number }) {
  return {
    speed: attributeFactor(a.speed, 0.3),
    shooting: attributeFactor(a.shooting, 0.35),
    passing: attributeFactor(a.passing, 0.35),
    jumping: attributeFactor(a.jumping, 0.35) * (passive?.jumping ?? 1),
    stamina: attributeFactor(a.stamina, 0.5) * (passive?.stamina ?? 1),
    agility: attributeFactor(a.agility, 0.4),
  };
}
