import type { CharacterDefinition } from "./characterTypes";

/** Always-on character traits. Small, flavourful edges that never need a button. */
export interface PassiveMods {
  /** Stamina factor (drain + recovery). */
  stamina: number;
  /** Jumping factor (take-off speed ∝ √factor). */
  jumping: number;
  /** Catch / dig / pass reach. */
  reach: number;
  /** Shot, spike and serve aim error. */
  aimError: number;
  /** Pass and set error. */
  passError: number;
  /** Shot and spike speed. */
  power: number;
  /** Volleyball: added to hit timing quality (more forgiving window). */
  timing: number;
  /** Handball: keeper save chance against this player's shots. */
  keeperSave: number;
  /** Handball steal chance. */
  steal: number;
}

export interface PassiveDef {
  name: string;
  description: string;
  mods: Partial<PassiveMods>;
}

const NONE: PassiveMods = { stamina: 1, jumping: 1, reach: 1, aimError: 1, passError: 1, power: 1, timing: 0, keeperSave: 1, steal: 1 };

export const PASSIVES: Record<string, PassiveDef> = {
  leif: { name: "Second Wind", description: "Stamina lasts longer and comes back fast.", mods: { stamina: 1.4 } },
  robin: { name: "Scrapper", description: "15% more reach for catches, digs and passes.", mods: { reach: 1.15 } },
  jovan: { name: "Skywalker", description: "Jumps about 12% higher.", mods: { jumping: 1.25 } },
  lennard: { name: "Sharpshooter", description: "Shots, spikes and serves are 30% more accurate.", mods: { aimError: 0.7 } },
  till: { name: "Vision", description: "Passes and sets are 35% more accurate.", mods: { passError: 0.65 } },
  erim: { name: "Ice Cold", description: "A more forgiving timing window, and keepers save his shots less often.", mods: { timing: 0.08, keeperSave: 0.88 } },
  leo: { name: "Heavy Hitter", description: "Shots and spikes fly 8% faster.", mods: { power: 1.08 } },
  tusya: { name: "Sticky Hands", description: "Steals work 35% more often and passes are a bit cleaner.", mods: { steal: 1.35, passError: 0.85 } },
};

const cache = new Map<string, PassiveMods>();

export function passiveDef(character: Pick<CharacterDefinition, "id"> | null | undefined): PassiveDef | null {
  return character ? (PASSIVES[character.id] ?? null) : null;
}

/** The character's passive modifiers (all neutral if they have none). */
export function passiveMods(character: Pick<CharacterDefinition, "id"> | null | undefined): PassiveMods {
  if (!character) return NONE;
  let m = cache.get(character.id);
  if (!m) {
    m = { ...NONE, ...(PASSIVES[character.id]?.mods ?? {}) };
    cache.set(character.id, m);
  }
  return m;
}
