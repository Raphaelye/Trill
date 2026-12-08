import type { ComponentPropsWithoutRef, CSSProperties } from "react";
import s from "./ChromeCandles.module.css";

/**
 * The two candles of the Trill mark, multiplied into a chart and cast in polished silver, lit by
 * a warm key light with a gold reflection (the sample trade is XAUUSD) and a cyan rim. The landing
 * hero stands them on graphite (marketing/hero/SilverCandles.tsx); the auth pages set them in a
 * Long position box (auth/AuthScene.tsx).
 *
 * Every y is a percentage of the stage's height (0 = top), every x and width of its width. The
 * stage is a size container positioned absolutely: give it its box with `className`.
 *
 * `flipped` mirrors the chart top to bottom (the hero's Long is its Short flipped). Lengths survive
 * a mirror, so the flip is a pure translate of each wick and body: compositor-only, no layout.
 */

export type ChromeCandle = {
  /** Centre, % of stage width. */
  x: number;
  /** Wick top, body top, body bottom, wick bottom: % of stage height. */
  high: number;
  top: number;
  bottom: number;
  low: number;
};

type Vars = CSSProperties & Record<`--${string}`, string | number>;

type ChromeCandlesProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  candles: readonly ChromeCandle[];
  /** Body width, % of stage width. Keep the bodies clearly taller than wide, or they read as cans. */
  bodyWidth: number;
  flipped?: boolean;
};

export function ChromeCandles({ candles, bodyWidth, flipped = false, className, ...rest }: ChromeCandlesProps) {
  return (
    <div
      {...rest}
      className={className ? `${s.stage} ${className}` : s.stage}
      data-flipped={flipped ? "" : undefined}
      aria-hidden="true"
    >
      {candles.map((c, i) => {
        // Mirrored, a span [a, b] moves to [100 - b, 100 - a].
        const style: Vars = {
          "--i": i,
          "--x": c.x,
          "--w": bodyWidth,
          "--wick-top": c.high,
          "--wick-h": c.low - c.high,
          "--wick-dy": 100 - c.low - c.high,
          "--body-top": c.top,
          "--body-h": c.bottom - c.top,
          "--body-dy": 100 - c.bottom - c.top,
        };
        return (
          <div key={c.x} className={s.candle} style={style}>
            <span className={s.wick} />
            <span className={s.body}>
              <span className={s.face} />
              <span className={s.stub} />
              <span className={s.sheen} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
