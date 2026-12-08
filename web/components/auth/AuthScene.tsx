import type { CSSProperties } from "react";
import { ChromeCandles, type ChromeCandle } from "@/components/brand/ChromeCandles";
import s from "./AuthScene.module.css";

/**
 * The auth pages' picture: the brand's chrome candles (the same ones as the landing hero) standing
 * in a TradingView Long position box, the trade the trader drew. Pure HTML/CSS.
 *
 * All y values are percentages of the scene's height, x of its width (the scene is 5:4).
 */

/** Sample XAUUSD Long, drawn to scale: 1% of scene height = 1.0692 price. R:R 2.71. */
const LEVELS = [
  { key: "tp", label: "TP", price: "3,979.90", y: 10 },
  { key: "entry", label: "Entry", price: "3,928.58", y: 58 },
  { key: "sl", label: "SL", price: "3,909.67", y: 75.7 },
] as const;

const BOX = { left: 6, right: 84 };

/** A pullback that dips through Entry, the turn, then the run whose wick pokes through TP. */
const CANDLES: readonly ChromeCandle[] = [
  { x: 14, high: 17, top: 22, bottom: 42, low: 46 },
  { x: 26, high: 38, top: 42, bottom: 62, low: 67 },
  { x: 38, high: 36, top: 40, bottom: 62, low: 70 },
  { x: 50, high: 20, top: 24, bottom: 40, low: 44 },
  { x: 62, high: 21, top: 24, bottom: 38, low: 42 },
  { x: 74, high: 5, top: 12, bottom: 38, low: 42 },
];

/** Body width, % of scene width: narrow enough that every body stands well taller than wide. */
const BODY_WIDTH = 6.4;

type Vars = CSSProperties & Record<`--${string}`, string | number>;

export function AuthScene() {
  const [tp, entry, sl] = LEVELS;

  return (
    <div className={s.scene} aria-hidden="true">
      <svg className={s.chart} viewBox="0 0 100 80" focusable="false">
        <defs>
          <pattern id="trill-grid" width="6.25" height="6.25" patternUnits="userSpaceOnUse">
            <path d="M6.25 0V6.25H0" fill="none" className={s.gridLine} />
          </pattern>
        </defs>
        <rect width="100" height="80" fill="url(#trill-grid)" />
        {/* viewBox height is 80, so a y percentage maps to y * 0.8. */}
        <rect
          className={s.target}
          x={BOX.left}
          y={tp.y * 0.8}
          width={BOX.right - BOX.left}
          height={(entry.y - tp.y) * 0.8}
        />
        <rect
          className={s.stop}
          x={BOX.left}
          y={entry.y * 0.8}
          width={BOX.right - BOX.left}
          height={(sl.y - entry.y) * 0.8}
        />
        <line
          className={s.entryLine}
          x1={BOX.left}
          x2={BOX.right}
          y1={entry.y * 0.8}
          y2={entry.y * 0.8}
        />
      </svg>

      <ChromeCandles className={s.candles} candles={CANDLES} bodyWidth={BODY_WIDTH} />

      {LEVELS.map((level) => (
        <span
          key={level.key}
          className={s.tag}
          data-level={level.key}
          style={{ "--y": level.y } as Vars}
        >
          {level.label} <span className={s.price}>{level.price}</span>
        </span>
      ))}
    </div>
  );
}
