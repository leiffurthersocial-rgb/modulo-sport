import type { SportDefinition, SportId } from "../types";
import { handballSport } from "../handball";
import { volleyballSport } from "../volleyball";
import { basketballSport } from "../basketball";
import { footballSport } from "../football";
import { boxingSport } from "../boxing";

/**
 * Central list of sports. To add a sport: create `sports/<id>/index.ts`
 * exporting a `SportDefinition`, add it here, and register its game component
 * in `gameComponents.tsx` once it is playable.
 */
const SPORTS: SportDefinition<unknown>[] = [
  handballSport as SportDefinition<unknown>,
  volleyballSport as SportDefinition<unknown>,
  boxingSport as SportDefinition<unknown>,
  basketballSport as SportDefinition<unknown>,
  footballSport as SportDefinition<unknown>,
];

const byId = new Map<string, SportDefinition<unknown>>(SPORTS.map((s) => [s.id, s]));

export const SportRegistry = {
  all: () => SPORTS,
  get: (id: SportId | string) => byId.get(id),
  playable: () => SPORTS.filter((s) => s.status === "playable"),
};
