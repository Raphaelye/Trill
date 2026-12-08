"use client";

import { ChromeCandles, type ChromeCandle } from "@/components/brand/ChromeCandles";
import { useHeroDirection } from "./HeroDirection";

/**
 * The hero's chrome candles (components/brand/ChromeCandles.tsx), lit by the hero's gold key light.
 *
 * The candles are the Short as a chart: a lower high, a small pullback, the drop through entry,
 * the long fall to target, a last push down. On desktop they step down from behind the phone to
 * the bottom right; on phones the first and last flank it. Choosing Long mirrors them top to
 * bottom, the same way the hero phone's Long chart is its Short chart flipped.
 *
 * The stage carries data-hero-bg, so the phone's pointer parallax drifts it opposite the phone.
 */

const CANDLES: readonly ChromeCandle[] = [
  { x: 5, high: 9, top: 15, bottom: 31, low: 37 },
  { x: 17.5, high: 19, top: 25, bottom: 42, low: 47 },
  { x: 30, high: 27, top: 33, bottom: 41, low: 50 },
  { x: 42.5, high: 23, top: 29, bottom: 49, low: 55 },
  { x: 55, high: 41, top: 47, bottom: 58, low: 64 },
  { x: 67.5, high: 45, top: 51, bottom: 76, low: 82 },
  { x: 80, high: 63, top: 69, bottom: 80, low: 86 },
  { x: 92.5, high: 71, top: 77, bottom: 91, low: 98 },
];

/** Body width, % of stage width. Narrow enough that each body stands 2–5× taller than wide. */
const BODY_WIDTH = 7.4;

export function SilverCandles({ className }: { className?: string }) {
  const { direction } = useHeroDirection();

  return (
    <ChromeCandles
      className={className}
      candles={CANDLES}
      bodyWidth={BODY_WIDTH}
      flipped={direction === "long"}
      data-hero-bg=""
    />
  );
}
