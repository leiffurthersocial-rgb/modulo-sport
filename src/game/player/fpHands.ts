import * as THREE from "three";

/**
 * First-person arm state. Sports write a base pose every frame and trigger
 * short one-shot poses on events (throw, bump, spike…); FirstPersonHands
 * renders and animates them. Plain mutable data, no React.
 */
export type HandPose =
  | "hidden"
  | "low" // relaxed, mostly below the view
  | "ready" // athletic ready stance, hands in view
  | "hold" // right hand under the held ball (handball)
  | "charge" // ball / arm cocked back (handball shot, volleyball hit charge)
  | "throw"
  | "pass"
  | "catch"
  | "bump" // forearm platform
  | "set" // hands above the forehead
  | "spikeLoad" // hitting arm high behind the head
  | "spike"
  | "block" // both hands high
  | "toss" // left hand holds the ball for a serve
  | "celebrate"
  | "guard" // boxing: fists up
  | "cover" // boxing: blocking, forearms in front of the face
  | "jab" // lead (left) straight
  | "cross" // rear (right) straight
  | "hook" // rear hook across
  | "hurt"; // knocked back

export const fpHands = {
  base: "low" as HandPose,
  oneShot: null as HandPose | null,
  oneShotLeft: 0,
  oneShotDuration: 0,
  /** 0–1, how far a charged pose is wound up. */
  charge: 0,
  /** World position the gripping hand should hold (the ball), or null. */
  grip: null as THREE.Vector3 | null,
  gripHand: "right" as "right" | "left",
  /** Team colour for the sleeves. */
  sleeve: "#c6ff3d",
  /** Skin colour of the controlled character. */
  skin: "#d6cfc3",
  /** Ability glow on the hands (0–1) and its colour. */
  glow: 0,
  glowColor: "#ffffff",
};

/** Plays a one-shot pose for `seconds`, then returns to the base pose. */
export function handsPlay(pose: HandPose, seconds = 0.32) {
  fpHands.oneShot = pose;
  fpHands.oneShotLeft = seconds;
  fpHands.oneShotDuration = seconds;
}

export function handsReset() {
  fpHands.base = "low";
  fpHands.oneShot = null;
  fpHands.oneShotLeft = 0;
  fpHands.charge = 0;
  fpHands.grip = null;
  fpHands.glow = 0;
}
