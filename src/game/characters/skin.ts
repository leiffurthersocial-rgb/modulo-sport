import type { CharacterDefinition } from "./characterTypes";

const MANNEQUIN_SKIN = "#d6cfc3";
/** Median skin colour of the athlete body texture. */
export const ATHLETE_TEXTURE_SKIN = "#a97250";

/** Skin colour matching how the character's body renders (used for the first-person hands). */
export function skinColorOf(character: CharacterDefinition): string {
  if (!character.model?.kit) return MANNEQUIN_SKIN;
  return character.appearance.skin ?? character.model.skinReference ?? ATHLETE_TEXTURE_SKIN;
}
