import type { CharacterDefinition } from "@/game/characters/characterTypes";
import type { BaseAbilityDef } from "./handball/handballAbilities";
import { handballAbilityFor } from "./handball/handballAbilities";
import { volleyballAbilityFor } from "./volleyball/volleyballAbilities";

/** A character's signature ability for a sport (for menus). Null if the sport has none. */
export function abilityForSport(character: CharacterDefinition, sportId: string, index = 0): BaseAbilityDef | null {
  switch (sportId) {
    case "handball":
      return handballAbilityFor(character.abilities, index);
    case "volleyball":
      return volleyballAbilityFor(character.abilities, index);
    default:
      return null;
  }
}
