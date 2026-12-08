import { create } from "zustand";
import type { CharacterAttributes } from "@/game/characters/characterTypes";

const OVERRIDE_KEY = "modulo-debug-stats";

function loadOverride(): CharacterAttributes | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OVERRIDE_KEY);
    return raw ? (JSON.parse(raw) as CharacterAttributes) : null;
  } catch {
    return null;
  }
}

/**
 * Debug / test mode state. Enabled from Settings → Graphics → "Debug mode"
 * (or `?debug` in the URL); the panel is opened from the pause menu (Pause → Debug) or with ` (Backquote).
 * Sports register their own commands via `DebugRegistry`.
 */
export interface DebugState {
  open: boolean;
  /** Global simulation speed multiplier. */
  timeScale: number;
  aiFrozen: boolean;
  infiniteStamina: boolean;
  /** Keep the player's ability permanently charged. */
  autoCharge: boolean;
  /** Draw Rapier colliders. */
  physicsDebug: boolean;
  /** Untextured grey world (layout / readability check). */
  greybox: boolean;
  /**
   * Custom stats for the player's own character (debug only). `null` = use the
   * character's real stats. Saved in localStorage so it survives restarts.
   */
  statOverride: CharacterAttributes | null;
  setStatOverride: (a: CharacterAttributes | null) => void;
  set: (p: Partial<Omit<DebugState, "set">>) => void;
}

export const useDebug = create<DebugState>()((set) => ({
  open: false,
  timeScale: 1,
  aiFrozen: false,
  infiniteStamina: false,
  autoCharge: false,
  physicsDebug: false,
  greybox: false,
  statOverride: loadOverride(),
  setStatOverride: (a) => {
    try {
      if (a) window.localStorage.setItem(OVERRIDE_KEY, JSON.stringify(a));
      else window.localStorage.removeItem(OVERRIDE_KEY);
    } catch {
      /* storage unavailable */
    }
    set({ statOverride: a });
  },
  set: (p) => set(p),
}));

export const getDebug = () => useDebug.getState();
