import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_CHARACTER_ID } from "@/data/characters/roster";
import type { Difficulty, RulesPreset } from "@/game/sports/handball/handballRules";
import type { SportId } from "@/game/sports/types";

/**
 * App / navigation state (menus). Game simulation state lives elsewhere
 * (`game/systems/*` and `matchStore`).
 */
export type Screen =
  | "menu"
  | "play"
  | "characters"
  | "sports"
  | "settings"
  | "credits"
  | "loading"
  | "game"
  | "results";

export interface MatchSetup {
  sportId: SportId;
  modeId: string;
  teamSize: number;
  duration: number; // seconds
  difficulty: Difficulty;
  rulesPreset: RulesPreset;
  /** Volleyball: points needed to win the set. */
  pointsToWin: number;
}

interface AppState {
  screen: Screen;
  /** Where "Back" from settings should return to. */
  settingsReturn: Screen;
  selectedCharacterId: string;
  setup: MatchSetup;
  paused: boolean;
  /** Increments to force a full match restart. */
  sessionKey: number;
  /** True once the user interacted (audio unlock etc.). */
  interacted: boolean;
  go: (screen: Screen) => void;
  openSettings: (from: Screen) => void;
  selectCharacter: (id: string) => void;
  updateSetup: (patch: Partial<MatchSetup>) => void;
  startMatch: () => void;
  restartMatch: () => void;
  setPaused: (paused: boolean) => void;
  quitToMenu: () => void;
  setInteracted: () => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      screen: "menu",
      settingsReturn: "menu",
      selectedCharacterId: DEFAULT_CHARACTER_ID,
      setup: {
        sportId: "handball",
        modeId: "quick-match",
        teamSize: 3,
        duration: 180,
        difficulty: "normal",
        rulesPreset: "casual",
        pointsToWin: 15,
      },
      paused: false,
      sessionKey: 0,
      interacted: false,
      go: (screen) => set({ screen, paused: false }),
      openSettings: (from) => set({ screen: "settings", settingsReturn: from }),
      selectCharacter: (id) => set({ selectedCharacterId: id }),
      updateSetup: (patch) => set((s) => ({ setup: { ...s.setup, ...patch } })),
      startMatch: () => set((s) => ({ screen: "loading", paused: false, sessionKey: s.sessionKey + 1 })),
      restartMatch: () => set((s) => ({ screen: "game", paused: false, sessionKey: s.sessionKey + 1 })),
      setPaused: (paused) => set({ paused }),
      quitToMenu: () => set({ screen: "menu", paused: false }),
      setInteracted: () => set({ interacted: true }),
    }),
    {
      name: "modulo-sport.app.v1",
      version: 1,
      // Only the player's choices persist; navigation always starts at the menu.
      partialize: (s) => ({ selectedCharacterId: s.selectedCharacterId, setup: s.setup }),
      // Fill in setup fields added after the save was written.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        const setup = { ...current.setup, ...(p.setup ?? {}) };
        if (setup.modeId === "penalty-shootout") setup.modeId = "quick-match";
        return { ...current, ...p, setup };
      },
    },
  ),
);

export const getApp = () => useApp.getState();
