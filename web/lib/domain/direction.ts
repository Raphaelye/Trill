/**
 * Trade direction, picked by the user on the Long / Short tabs (PRD §6.4).
 * It is never inferred from the image.
 */
export type Direction = "long" | "short";

export const DIRECTIONS: readonly Direction[] = ["long", "short"];

export const DIRECTION_LABEL: Record<Direction, string> = {
  long: "Long",
  short: "Short",
};
