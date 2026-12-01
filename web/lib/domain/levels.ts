import type { Direction } from "./direction";
import type { PriceLevels } from "./signals";

/**
 * Do the levels fit the direction picked by tab (PRD §6.6)? Run on read and again on every edit.
 * Long: SL < Entry < TP. Short: TP < Entry < SL.
 */
export type LevelsCheck =
  | { kind: "ok" }
  /** The numbers fit the other direction: offer a one-click switch of tab. */
  | { kind: "other_direction"; other: Direction }
  /** They fit neither direction. */
  | { kind: "out_of_order" };

export function fitsDirection(direction: Direction, levels: PriceLevels): boolean {
  const { entry, stopLoss, takeProfit } = levels;
  return direction === "long"
    ? stopLoss < entry && entry < takeProfit
    : takeProfit < entry && entry < stopLoss;
}

export function checkLevels(direction: Direction, levels: PriceLevels): LevelsCheck {
  if (fitsDirection(direction, levels)) return { kind: "ok" };
  const other: Direction = direction === "long" ? "short" : "long";
  return fitsDirection(other, levels) ? { kind: "other_direction", other } : { kind: "out_of_order" };
}

/**
 * A price as typed or printed on a chart: "3,928.58", "3928.58", "1.08420". Thousands separators
 * and spaces are dropped; anything else that isn't a positive decimal number is null.
 */
export function parsePrice(text: string): number | null {
  const clean = text.replace(/[,\s'  ]/g, "");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 ? value : null;
}

/** Decimal places typed in a price, so "3928.580" can be held to the symbol's precision. */
export function decimalsOf(text: string): number {
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}
