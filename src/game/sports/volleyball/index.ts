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
  players: { min: 1, max: 6, default: 4, official: 6 },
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
      options: { teamSize: true, duration: false, difficulty: true, points: true },
      setupNote:
        "Rally scoring, win by 2, max 3 touches per side. Hits are about timing, not charging: in the air, jump when the ring closes and meet the ball at the top of your jump; standing, just get the ball close to your hitting hand. Pass plays it where you look; tap Pass to call for a set. The floor marker shows where the ball will land. In 1v1 you may play all three touches yourself.",
    },
    {
      id: "spike-practice",
      name: "Spike Practice",
      tagline: "Your setter. Your show.",
      description: "60 seconds. Your AI setter feeds you perfect sets — spike into the court, chain kills, and hit the glowing bullseye for +3 points and +2 seconds.",
      status: "playable",
      options: { teamSize: false, duration: false, difficulty: false },
      setupNote: "Stand near the net, tap Pass (Q) to call for a set, jump (Space) and hit (Shoot) as the ball arrives. Meet it at the very top of your jump for a perfect spike; Pass in the air tips it over the block.",
    },
  ],
  defaultRules: { pointsToWinSet: 15, setsToWin: 1, winBy: 2, maxTouches: 3, rotation: true, netHeight: 2.35 },
  controls: [
    { action: "Move / look", keyboard: "W A S D + mouse", touch: "Stick + swipe" },
    { action: "Serve (hold = harder, the marker shows where it lands)", keyboard: "Left mouse / F", touch: "Serve" },
    { action: "Hit / spike: press as the ball arrives; meet it at the top of your jump for full power", keyboard: "Left mouse / F", touch: "Hit" },
    { action: "Bump / set where you look or to the teammate you look at · tap = call for set", keyboard: "Right mouse / Q", touch: "Set" },
    { action: "Jump (spike / block)", keyboard: "Space", touch: "Jump" },
    { action: "Volleyball ability", keyboard: "C", touch: "Ability" },
  ],
};
