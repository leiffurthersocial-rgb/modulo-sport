import { interactionGroups } from "@react-three/rapier";

/**
 * Collision layers. Keeping them central makes it easy for future sports
 * (volleyball net, basketball rim) to add their own.
 */
export const Layer = {
  Environment: 0,
  Player: 1,
  AI: 2,
  Ball: 3,
  GoalFrame: 4,
  GoalNet: 5,
  Sensor: 6,
} as const;

export const Groups = {
  environment: interactionGroups(Layer.Environment, [Layer.Player, Layer.AI, Layer.Ball]),
  player: interactionGroups(Layer.Player, [Layer.Environment, Layer.Ball, Layer.GoalFrame, Layer.GoalNet, Layer.AI]),
  ai: interactionGroups(Layer.AI, [Layer.Ball, Layer.Player, Layer.Environment]),
  ball: interactionGroups(Layer.Ball, [Layer.Environment, Layer.Player, Layer.AI, Layer.GoalFrame, Layer.GoalNet]),
  /** Ball while held: collides with nothing. */
  ballHeld: interactionGroups(Layer.Ball, []),
  goalFrame: interactionGroups(Layer.GoalFrame, [Layer.Ball, Layer.Player]),
  goalNet: interactionGroups(Layer.GoalNet, [Layer.Ball, Layer.Player]),
};
