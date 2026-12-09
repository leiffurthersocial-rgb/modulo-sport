"use client";

import { useEffect, useMemo } from "react";
import { useDebug } from "@/stores/debugStore";
import { useSettings } from "@/stores/settingsStore";
import { attributeFactors } from "./CharacterRegistry";
import { passiveMods } from "./passives";
import type { CharacterAttributes, CharacterDefinition } from "./characterTypes";

/** Debug mode is on (Settings toggle or `?debug` in the URL). */
export function useDebugActive(): boolean {
  const setting = useSettings((s) => s.debugMode);
  return setting || (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug"));
}

/**
 * The player's stat multipliers. In debug mode the custom stats from the debug
 * panel replace the character's own, and are written into the sim's athlete
 * (`target.factors`) live, so AI-facing logic sees them too.
 */
export function useHumanFactors(character: CharacterDefinition, target: { factors: ReturnType<typeof attributeFactors> }) {
  const override = useDebug((s) => s.statOverride);
  const debug = useDebugActive();
  const attrs: CharacterAttributes = debug && override ? override : character.attributes;
  const factors = useMemo(() => attributeFactors(attrs, passiveMods(character)), [attrs, character]);
  useEffect(() => {
    Object.assign(target.factors, factors);
  }, [target, factors]);
  return factors;
}
