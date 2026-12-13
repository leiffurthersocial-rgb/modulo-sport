import type { QualityLevel, ShadowQuality } from "@/stores/settingsStore";

/** Render settings derived from the selected quality preset. */
export interface QualityProfile {
  dpr: [number, number];
  antialias: boolean;
  textures: boolean;
  environmentMap: boolean;
  shadowMapSize: number;
  /** Max number of extra decorative props / instanced details. */
  detail: 0 | 1 | 2;
  /** Post-processing: 0 none, 1 bloom + grade + vignette + SMAA, 2 also ambient occlusion. */
  post: 0 | 1 | 2;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityProfile> = {
  low: { dpr: [0.75, 1], antialias: false, textures: false, environmentMap: false, shadowMapSize: 512, detail: 0, post: 0 },
  medium: { dpr: [1, 1.5], antialias: true, textures: true, environmentMap: true, shadowMapSize: 1024, detail: 1, post: 1 },
  high: { dpr: [1, 2], antialias: true, textures: true, environmentMap: true, shadowMapSize: 2048, detail: 2, post: 2 },
};

/** Battery saver: frame-rate caps (in a live match / in menus or paused). */
export const BATTERY_SAVER_FPS = { game: 30, idle: 15 };

/** Quality profile with battery saver applied on top of the chosen preset. */
export function effectiveProfile(q: QualityLevel, batterySaver: boolean): QualityProfile {
  const p = QUALITY_PRESETS[q];
  if (!batterySaver) return p;
  return { ...p, dpr: [0.7, 1], antialias: false, environmentMap: false, detail: Math.min(p.detail, 1) as 0 | 1, post: 0 };
}

export function shadowMapSize(q: QualityLevel, s: ShadowQuality): number {
  if (s === "off") return 0;
  const base = QUALITY_PRESETS[q].shadowMapSize;
  return s === "low" ? Math.min(base, 1024) : Math.max(base, 2048);
}

export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(pointer: coarse)").matches ||
    // iPadOS reports as Mac but has touch points
    (navigator.maxTouchPoints ?? 0) > 1
  );
}

export function isIPad(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Pick a reasonable default for the current device. */
export function detectQuality(): { quality: QualityLevel; shadows: ShadowQuality } {
  if (typeof window === "undefined") return { quality: "medium", shadows: "low" };
  const cores = navigator.hardwareConcurrency ?? 4;
  const touch = isTouchDevice();
  let renderer = "";
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    }
  } catch {
    /* ignore */
  }
  const r = renderer.toLowerCase();
  const strongGpu = /apple m\d|apple gpu|nvidia|radeon|rtx|geforce/.test(r) && !touch;
  if (touch) return { quality: "medium", shadows: "low" };
  if (strongGpu && cores >= 8) return { quality: "high", shadows: "high" };
  if (/intel/.test(r) && cores <= 4) return { quality: "low", shadows: "off" };
  return { quality: "medium", shadows: "low" };
}
