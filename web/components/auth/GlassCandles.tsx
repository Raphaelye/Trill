import type { CSSProperties } from "react";
import s from "./GlassCandles.module.css";

/**
 * Glass candlesticks standing in a TradingView Long position box: the two candles of the
 * Trill mark, multiplied and set on the chart the trader drew. Pure HTML/CSS: each candle is
 * frosted glass (backdrop-filter), and the coloured target and stop zones behind it are what
 * the glass blurs, which is what makes it read as glass.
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

type Candle = {
  x: number;
  /** Wick top and bottom. */
  high: number;
  low: number;
  /** Body top and bottom. */
  top: number;
  bottom: number;
  up: boolean;
};

/** A pullback to Entry, then the run to TP. Each open is the previous close. */
const CANDLES: readonly Candle[] = [
  { x: 14, high: 45.4, low: 74.4, top: 50.4, bottom: 70.6, up: true },
  { x: 29, high: 45.4, low: 70.6, top: 50.4, bottom: 63.1, up: false },
  { x: 44, high: 28.9, low: 68.1, top: 35.3, bottom: 63.1, up: true },
  { x: 59, high: 30.2, low: 51.7, top: 35.3, bottom: 45.4, up: false },
  /* The run to target: its wick pokes through TP. */
  { x: 74, high: 7.5, low: 50.4, top: 12.5, bottom: 45.4, up: true },
];

type Vars = CSSProperties & Record<`--${string}`, string | number>;

export function GlassCandles() {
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

      {CANDLES.map((candle, index) => {
        const span = candle.low - candle.high;
        const style: Vars = {
          "--i": index,
          "--x": candle.x,
          "--high": candle.high,
          "--low": candle.low,
          "--body-top": `${((candle.top - candle.high) / span) * 100}%`,
          "--body-height": `${((candle.bottom - candle.top) / span) * 100}%`,
        };
        return (
          <div key={candle.x} className={s.candle} data-up={candle.up ? "" : undefined} style={style}>
            <span className={s.wick} />
            <span className={s.body} />
          </div>
        );
      })}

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
