import type { SportDefinition } from "../types";
import { handballCourt } from "../handball/handballCourt";

/** Indoor football — placeholder. Uses the handball court and goals, like most school halls. */
export interface FootballRules {
  matchDuration: number;
}

export const footballSport: SportDefinition<FootballRules> = {
  id: "football",
  name: "Indoor Football",
  short: "FB",
  tagline: "Small goals, big rivalries.",
  description: "Futsal-style indoor football on the handball court.",
  status: "coming-soon",
  players: { min: 1, max: 5, default: 4, official: 5 },
  roles: ["field", "goalkeeper"],
  ball: {
    radius: 0.1,
    mass: 0.42,
    restitution: 0.45,
    friction: 0.9,
    linearDamping: 0.12,
    angularDamping: 0.3,
    magnus: 0.0012,
    colors: ["#f5f5f0", "#202020"],
  },
  court: handballCourt,
  modes: [
    {
      id: "match",
      name: "Match",
      tagline: "Coming soon",
      description: "Small-sided indoor football.",
      status: "coming-soon",
      options: { teamSize: true, duration: true, difficulty: true, rulesPreset: false },
    },
  ],
  defaultRules: { matchDuration: 300 },
  controls: [],
};
