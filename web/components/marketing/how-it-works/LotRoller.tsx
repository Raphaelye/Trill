import type { CSSProperties } from "react";
import s from "./HowItWorks.module.css";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * A figure whose digits roll to their new values when it changes ("0.52" → "0.91").
 * Each digit is a 0–9 strip moved with a transform transition, so nothing reflows.
 * Callers keep the character count fixed (lot sizes are always "d.dd").
 */
export function LotRoller({ value }: { value: string }) {
  return (
    <span className={s.roller} aria-hidden="true">
      {value.split("").map((ch, i) => {
        const digit = Number(ch);
        if (ch === " " || Number.isNaN(digit)) {
          return (
            <span key={i} className={s.rollerChar}>
              {ch}
            </span>
          );
        }
        return (
          <span key={i} className={s.rollerCol}>
            <span className={s.rollerStrip} style={{ "--d": digit } as CSSProperties}>
              {DIGITS.map((n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
