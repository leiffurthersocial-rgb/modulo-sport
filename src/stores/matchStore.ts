import { create } from "zustand";

/**
 * UI-facing match state. The simulation writes here (throttled, only on
 * change) and React HUD components subscribe with selectors. The hot
 * per-frame data (positions, velocities) never goes through React.
 */

export type MatchPhase = "countdown" | "live" | "goal" | "stoppage" | "ended";

export interface PlayerStats {
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  passes: number;
  passesCompleted: number;
  steals: number;
  saves: number;
  turnovers: number;
  bestStreak: number;
}

export const emptyStats = (): PlayerStats => ({
  goals: 0,
  assists: 0,
  shots: 0,
  shotsOnTarget: 0,
  passes: 0,
  passesCompleted: 0,
  steals: 0,
  saves: 0,
  turnovers: 0,
  bestStreak: 0,
});

export type ToastKind = "goal" | "info" | "streak" | "warning" | "achievement";

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  subtitle?: string;
  createdAt: number;
}

export interface ModeInfo {
  /** Primary label, e.g. "Round 3 / 5" or "Targets". */
  label?: string;
  /** Secondary value, e.g. training points. */
  value?: string;
}

export interface MatchResult {
  modeId: string;
  score: [number, number];
  humanTeam: 0 | 1;
  stats: PlayerStats;
  teamShots: [number, number];
  durationPlayed: number;
  rating: number;
  headline: string;
  extra?: { label: string; value: string }[];
  /** Sport-specific stat rows; replaces the default handball rows when set. */
  rows?: Array<[string, string | number]>;
  /** Best player of the match (any team). */
  mvp?: { name: string; color: string; line: string; isHuman: boolean };
}

interface MatchState {
  phase: MatchPhase;
  score: [number, number];
  clock: number;
  timed: boolean;
  countdown: number;
  possession: -1 | 0 | 1;
  hasBall: boolean;
  charge: number;
  /** Volleyball: seconds until the player should jump for the attack (-1 = no cue). */
  jumpCue: number;
  stamina: number;
  carryRule: "casual" | "off";
  nearBall: boolean;
  canSteal: boolean;
  streak: number;
  /** Human's signature ability (HUD). */
  abilityName: string;
  abilityGlyph: string;
  abilityColor: string;
  abilityDescription: string;
  /** 0 … 1 recharge. */
  abilityCharge: number;
  /** 0 … 1 remaining while active. */
  abilityLeft: number;
  abilityArmed: boolean;
  /** What the armed ability is waiting for. */
  abilityArmedHint: string;
  /** Ability id of the player's ability (for the screen effects). */
  abilityId: string;
  /** The player is in an ability's sky jump. */
  abilityFlying: boolean;
  /** Last ability activation splash (seq changes on every activation). */
  abilityFx: { seq: number; name: string; tagline: string; color: string; style: string } | null;
  /** Sport-specific key hints (desktop) — overrides the default handball hints. */
  customHints: Array<[string, string]> | null;
  /** Sport-specific labels for the two big touch buttons. */
  actionLabels: { primary: string; pass: string; jump?: string } | null;
  /** Player names per team, shown during the opening countdown. */
  lineups: [string[], string[]] | null;
  teamNames: [string, string];
  teamColors: [string, string];
  modeInfo: ModeInfo;
  toasts: Toast[];
  stats: PlayerStats;
  result: MatchResult | null;
  /** Generic setter that skips identical values to avoid re-renders. */
  patch: (p: Partial<Omit<MatchState, "patch" | "toast" | "dismiss" | "reset">>) => void;
  toast: (t: Omit<Toast, "id" | "createdAt">) => void;
  dismiss: (id: number) => void;
  reset: () => void;
}

let toastId = 1;

const initial = () => ({
  phase: "countdown" as MatchPhase,
  score: [0, 0] as [number, number],
  clock: 0,
  timed: false,
  countdown: 0,
  possession: -1 as -1 | 0 | 1,
  hasBall: false,
  charge: 0,
  jumpCue: -1,
  stamina: 1,
  carryRule: "casual" as const,
  nearBall: false,
  canSteal: false,
  streak: 0,
  abilityName: "",
  abilityGlyph: "",
  abilityColor: "#ffffff",
  abilityDescription: "",
  abilityCharge: 0,
  abilityLeft: 0,
  abilityArmed: false,
  abilityArmedHint: "",
  abilityId: "",
  abilityFlying: false,
  abilityFx: null as { seq: number; name: string; tagline: string; color: string; style: string } | null,
  customHints: null as Array<[string, string]> | null,
  actionLabels: null as { primary: string; pass: string; jump?: string } | null,
  lineups: null as [string[], string[]] | null,
  teamNames: ["Lime", "Orange"] as [string, string],
  teamColors: ["#c6ff3d", "#ff7a2f"] as [string, string],
  modeInfo: {} as ModeInfo,
  toasts: [] as Toast[],
  stats: emptyStats(),
  result: null as MatchResult | null,
});

export const useMatch = create<MatchState>()((set, get) => ({
  ...initial(),
  patch: (p) => {
    const s = get() as unknown as Record<string, unknown>;
    let changed = false;
    for (const k in p) {
      const v = (p as Record<string, unknown>)[k];
      if (s[k] !== v) {
        changed = true;
        break;
      }
    }
    if (changed) set(p);
  },
  toast: (t) => {
    const toast: Toast = { ...t, id: toastId++, createdAt: performance.now() };
    set((s) => ({ toasts: [...s.toasts.slice(-3), toast] }));
    const ttl = t.kind === "goal" ? 2600 : 2000;
    setTimeout(() => get().dismiss(toast.id), ttl);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
  reset: () => set(initial()),
}));

export const getMatch = () => useMatch.getState();
