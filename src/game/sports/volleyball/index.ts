import type { CourtLayout, HallDimensions, SportDefinition } from "../types";

/**
 * Volleyball. Rally scoring, max three touches per side, no double touches,
 * serving with rotation of the server, spikes, sets, digs and blocks at the
 * net. Played first-person on the 18 × 9 m court in the middle of the hall.
 */
export interface VolleyballRules {
  pointsToWinSet: number;
  setsToWin: number;
  winBy: number;
  maxTouches: number;
  rotation: boolean;
  netHeight: number;
}

export const VB_COURT = { halfLength: 9, halfWidth: 4.5, attackLine: 3 };

export function volleyballCourt(_hall: HallDimensions): CourtLayout {
  const hx = VB_COURT.halfLength;
  const hz = VB_COURT.halfWidth;
  const attack = VB_COURT.attackLine;
  return {
    length: hx * 2,
    width: hz * 2,
    clip: { halfX: hx, halfZ: hz },
    markings: [
      { type: "line", a: [-hx, -hz], b: [hx, -hz] },
      { type: "line", a: [-hx, hz], b: [hx, hz] },
      { type: "line", a: [-hx, -hz], b: [-hx, hz] },
      { type: "line", a: [hx, -hz], b: [hx, hz] },
      { type: "line", a: [0, -hz], b: [0, hz] },
      { type: "line", a: [-attack, -hz], b: [-attack, hz] },
      { type: "line", a: [attack, -hz], b: [attack, hz] },
    ],
  };
}

export const volleyballSport: SportDefinition<VolleyballRules> = {
  id: "volleyball",
  name: "Volleyball",
  short: "VB",
  tagline: "Bump, set, spike.",
  description: "Rally scoring, serving, setting, spiking and blocking at the net — with your own volleyball ability.",
  status: "playable",
  players: { min: 2, max: 6, default: 4, official: 6 },
  roles: ["setter", "outside", "middle", "opposite", "libero"],
  ball: {
    radius: 0.105,
    mass: 0.27,
    restitution: 0.62,
    friction: 0.6,
    linearDamping: 0.22,
    angularDamping: 0.3,
    magnus: 0.0018,
    colors: ["#f6f3e6", "#2f62c9"],
  },
  court: volleyballCourt,
  modes: [
    {
      id: "match",
      name: "Match",
      tagline: "Rally to victory.",
      description: "One set against the AI. Serve, receive, set and spike. Your AI teammates set you up when you call for it.",
      status: "playable",
      options: { teamSize: true, duration: false, difficulty: true, rulesPreset: false, points: true },
      setupNote:
        "Rally scoring, win by 2. Max 3 touches per side, no player twice in a row. Hold Shoot to serve. Shoot = hit / spike where you aim, Pass = bump / set to a teammate (on the 3rd touch it goes over). Jump at the net to spike and block.",
    },
    {
      id: "spike-practice",
      name: "Spike Practice",
      tagline: "Your setter. Your show.",
      description: "60 seconds. Your AI setter feeds you perfect sets — jump, spike into the court and chain kills for bonus points.",
      status: "playable",
      options: { teamSize: false, duration: false, difficulty: false, rulesPreset: false },
      setupNote: "Stand near the net, press Pass (Q) to call for a set, jump (Space) and hit (LMB / F) at the top of the jump. Aim at the open floor.",
    },
  ],
  defaultRules: { pointsToWinSet: 15, setsToWin: 1, winBy: 2, maxTouches: 3, rotation: true, netHeight: 2.35 },
  controls: [
    { action: "Move / look", keyboard: "W A S D + mouse", touch: "Stick + swipe" },
    { action: "Serve (hold for power)", keyboard: "Left mouse / F", touch: "Serve" },
    { action: "Hit / spike where you aim", keyboard: "Left mouse / F", touch: "Hit" },
    { action: "Bump / set to teammate · call for set", keyboard: "Right mouse / Q", touch: "Set" },
    { action: "Jump (spike / block)", keyboard: "Space", touch: "Jump" },
    { action: "Volleyball ability", keyboard: "C", touch: "Ability" },
  ],
};
