/** Customisable on-screen touch buttons (Settings → Controls → Touch). */
export type TouchButtonId = "primary" | "pass" | "jump" | "ability" | "sprint";

/** Centre of the button as a fraction of the screen (0–1), plus a size multiplier. */
export interface TouchButtonPlacement {
  x: number;
  y: number;
  scale: number;
}

export type TouchLayout = Record<TouchButtonId, TouchButtonPlacement>;

/** Matches the original fixed layout on a landscape iPad. */
export const DEFAULT_TOUCH_LAYOUT: TouchLayout = {
  primary: { x: 0.93, y: 0.86, scale: 1 },
  pass: { x: 0.835, y: 0.79, scale: 1 },
  jump: { x: 0.835, y: 0.915, scale: 1 },
  ability: { x: 0.835, y: 0.665, scale: 1 },
  sprint: { x: 0.5, y: 0.94, scale: 1 },
};

export const TOUCH_BUTTONS: Record<TouchButtonId, { label: string; size: number; shape: "round" | "pill" }> = {
  primary: { label: "Shoot / Hit", size: 112, shape: "round" },
  pass: { label: "Pass / Grab", size: 80, shape: "round" },
  jump: { label: "Jump", size: 64, shape: "round" },
  ability: { label: "Ability", size: 64, shape: "round" },
  sprint: { label: "Sprint", size: 48, shape: "pill" },
};

export const clampPlacement = (p: TouchButtonPlacement): TouchButtonPlacement => ({
  x: Math.min(0.97, Math.max(0.03, p.x)),
  y: Math.min(0.96, Math.max(0.06, p.y)),
  scale: Math.min(1.8, Math.max(0.6, p.scale)),
});
