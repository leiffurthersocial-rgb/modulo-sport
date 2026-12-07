import * as THREE from "three";
import type { CharacterDefinition } from "./characterTypes";

/** Median skin colour of the athlete body texture (before `skinTone`). */
const TEXTURE_SKIN = new THREE.Color("#a97250");
const MANNEQUIN_SKIN = "#d6cfc3";

/** Skin colour matching how the character's body renders (used for the first-person hands). */
export function skinColorOf(character: CharacterDefinition): string {
  if (!character.model?.kit) return MANNEQUIN_SKIN;
  const tone = character.appearance.skinTone ?? 1;
  return "#" + TEXTURE_SKIN.clone().multiplyScalar(tone).getHexString();
}
