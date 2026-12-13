import type { SportDefinition } from "../types";
import { handballCourt } from "./handballCourt";
import { defaultHandballRules, type HandballRules } from "./handballRules";

export const handballSport: SportDefinition<HandballRules> = {
  id: "handball",
  name: "Handball",
  short: "HB",
  tagline: "Fast breaks. Jump shots. Small goals.",
  description:
    "Small-sided school handball across the whole hall. Pass, dribble, jump into the shot and beat the keeper.",
  status: "playable",
  players: { min: 1, max: 4, default: 3, official: 7 },
  roles: ["field", "goalkeeper"],
  ball: {
    // Size 2 handball (≈ 54–56 cm circumference).
    radius: 0.0875,
    mass: 0.34,
    restitution: 0.68,
    friction: 0.85,
    linearDamping: 0.08,
    angularDamping: 0.35,
    magnus: 0.0009,
    colors: ["#f5f5f0", "#c6ff3d"],
  },
  court: handballCourt,
  modes: [
    {
      id: "quick-match",
      name: "Quick Match",
      tagline: "Pick teams. Play. Win.",
      description: "A timed small-sided match against AI. Throw-off, keepers, full scoreboard and stats.",
      status: "playable",
      options: { teamSize: true, duration: true, difficulty: true },
    },
    {
      id: "free-play",
      name: "Free Play",
      tagline: "No clock. No pressure.",
      description: "Explore the whole hall, practise passing and shooting, and experiment with the ball physics.",
      status: "playable",
      options: { teamSize: false, duration: false, difficulty: true },
    },
    {
      id: "training",
      name: "Training",
      tagline: "Accuracy under the clock.",
      description: "Hit the lit targets in the goal before time runs out. Build streaks for bonus points.",
      status: "playable",
      options: { teamSize: false, duration: false, difficulty: false },
    },
    {
      id: "shootout",
      name: "Shootout",
      tagline: "Three lives. Beat the keeper.",
      description: "Arcade duel against an ever-sharper keeper. The spot moves after every goal, the shot clock shrinks, corners and ability shots score big. Chase your best.",
      status: "playable",
      options: { teamSize: false, duration: false, difficulty: false },
      setupNote:
        "Score to survive: a save, a miss or running out the shot clock costs a life. Streaks multiply points (up to ×5); top corners ×1.5, ability shots ×1.3, quick release +50. Every 5th goal gives a life back.",
    },
  ],
  defaultRules: defaultHandballRules,
  controls: [
    { action: "Move", keyboard: "W A S D", touch: "Left stick" },
    { action: "Look", keyboard: "Mouse", touch: "Drag right side" },
    { action: "Sprint", keyboard: "Shift", touch: "Push stick to edge / Sprint" },
    { action: "Shoot (hold to charge)", keyboard: "Left mouse", touch: "Shoot" },
    { action: "Pass", keyboard: "Right mouse / Q", touch: "Pass" },
    { action: "Character ability", keyboard: "C", touch: "Ability" },
    { action: "Jump / block", keyboard: "Space", touch: "Jump" },
    { action: "Pick up / steal", keyboard: "E", touch: "Grab" },
    { action: "Pause", keyboard: "Esc", touch: "Pause" },
  ],
};
