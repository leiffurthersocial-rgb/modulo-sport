import { create } from "zustand";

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
  set: (p) => set(p),
}));

export const getDebug = () => useDebug.getState();
