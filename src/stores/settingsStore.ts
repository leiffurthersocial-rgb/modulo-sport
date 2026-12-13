import { create } from "zustand";
import { DEFAULT_TOUCH_LAYOUT, type TouchLayout } from "@/game/core/touchLayout";
import { persist } from "zustand/middleware";

export type QualityLevel = "low" | "medium" | "high";
export type ShadowQuality = "off" | "low" | "high";

export type BindableAction =
  | "forward"
  | "back"
  | "left"
  | "right"
  | "sprint"
  | "jump"
  | "interact"
  | "shoot"
  | "ability"
  | "pass"
  | "dribble"
  | "pause";

export type KeyBindings = Record<BindableAction, string>;

export const DEFAULT_BINDINGS: KeyBindings = {
  forward: "KeyW",
  back: "KeyS",
  left: "KeyA",
  right: "KeyD",
  sprint: "ShiftLeft",
  jump: "Space",
  interact: "KeyE",
  shoot: "KeyF",
  ability: "KeyC",
  pass: "KeyQ",
  dribble: "KeyR",
  pause: "Escape",
};

export interface Settings {
  mouseSensitivity: number; // 0.1 – 3
  cameraSensitivity: number; // overall look multiplier 0.5 – 2
  touchSensitivity: number; // 0.3 – 3
  invertY: boolean;
  fov: number;
  quality: QualityLevel;
  shadows: ShadowQuality;
  masterVolume: number; // 0 – 1
  sfxVolume: number;
  musicVolume: number;
  ambienceVolume: number;
  headBob: boolean;
  /** First-person arms and hands. */
  showHands: boolean;
  /** Classmates' names above their heads. */
  nameTags: boolean;
  /** AI classmates use their abilities too. */
  botAbilities: boolean;
  /** Arcade twists: On Fire streaks and the Golden Ball. */
  arcadeTwists: boolean;
  /** Position and size of each on-screen touch button. */
  touchLayout: TouchLayout;
  /** Size multiplier for all touch buttons. */
  touchButtonScale: number;
  /** Size multiplier for the movement stick. */
  stickScale: number;
  reducedMotion: boolean;
  slowMotionGoals: boolean;
  showFps: boolean;
  /** 30 fps cap, lower resolution, no shadows / reflections / anti-aliasing. */
  batterySaver: boolean;
  /** Shows the in-game test panel (` key). */
  debugMode: boolean;
  bindings: KeyBindings;
  /** Has the auto-detected quality been applied once? */
  qualityDetected: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  mouseSensitivity: 1,
  cameraSensitivity: 1,
  touchSensitivity: 1,
  invertY: false,
  fov: 110,
  quality: "medium",
  shadows: "low",
  masterVolume: 0.85,
  sfxVolume: 0.9,
  musicVolume: 0.45,
  ambienceVolume: 0.6,
  headBob: true,
  showHands: true,
  nameTags: true,
  botAbilities: false,
  arcadeTwists: true,
  touchLayout: DEFAULT_TOUCH_LAYOUT,
  touchButtonScale: 1,
  stickScale: 1,
  reducedMotion: false,
  slowMotionGoals: true,
  showFps: false,
  batterySaver: false,
  debugMode: false,
  bindings: DEFAULT_BINDINGS,
  qualityDetected: false,
};

interface SettingsState extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  setBinding: (action: BindableAction, code: string) => void;
  resetBindings: () => void;
  resetAll: () => void;
}

export const SETTINGS_VERSION = 3;

/** Upgrades persisted settings from older versions. Custom values are kept. */
export function migrateSettings(persisted: unknown, version: number): Partial<Settings> {
  const p = { ...((persisted ?? {}) as Partial<Settings>) };
  if (version < 2 && (p.fov === undefined || p.fov === 75)) p.fov = 90;
  if (version < 3 && (p.fov === undefined || p.fov === 90)) p.fov = 110;
  return p;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      setBinding: (action, code) =>
        set((s) => {
          // Swap if another action already uses this key.
          const bindings = { ...s.bindings };
          const clash = (Object.keys(bindings) as BindableAction[]).find((a) => bindings[a] === code);
          if (clash && clash !== action) bindings[clash] = s.bindings[action];
          bindings[action] = code;
          return { bindings };
        }),
      resetBindings: () => set({ bindings: DEFAULT_BINDINGS }),
      resetAll: () => set({ ...DEFAULT_SETTINGS, qualityDetected: true }),
    }),
    {
      name: "modulo-sport.settings.v1",
      version: SETTINGS_VERSION,
      // v2: wider default field of view (75° → 90°); v3: 90° → 110°. Custom values are kept.
      migrate: (persisted, version) => migrateSettings(persisted, version) as Settings,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Settings>;
        const layout = { ...DEFAULT_TOUCH_LAYOUT };
        for (const k of Object.keys(layout) as Array<keyof TouchLayout>) if (p.touchLayout?.[k]) layout[k] = { ...layout[k], ...p.touchLayout[k] };
        return { ...current, ...p, bindings: { ...DEFAULT_BINDINGS, ...(p.bindings ?? {}) }, touchLayout: layout };
      },
    },
  ),
);

/** Non-reactive accessor for the game loop. */
export const getSettings = () => useSettings.getState();
