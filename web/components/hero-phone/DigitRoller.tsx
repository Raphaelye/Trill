import s from "./heroPhone.module.css";
import { ODO_STRIP_LENGTH, SPIN_STRIP_LENGTH, spinStrip } from "./heroPhone.data";

export type RollerMode = "spin" | "odo";

const ODO_STRIP = Array.from({ length: ODO_STRIP_LENGTH }, (_, i) => i % 10);

interface DigitRollerProps {
  value: string;
  /**
   * spin: each column spins through shuffled digits and decelerates onto its digit.
   * odo: columns behave like a mechanical odometer driven by one running total.
   */
  mode: RollerMode;
  /** data-hp name of the roller; the timeline finds its strips through it. */
  part: string;
  seed?: number;
}

const isDigit = (ch: string) => ch >= "0" && ch <= "9";

/**
 * Odometer digits made of vertical strips. Only `transform` changes while rolling,
 * so digits never trigger layout. The static render shows `value`.
 */
/** Place value of each digit, right to left: "2.67" → [100, 10, 1] (non-digits get 0). */
function placeValues(chars: string[]): number[] {
  const places: number[] = [];
  let exponent = 0;
  for (let i = chars.length - 1; i >= 0; i--) {
    places[i] = isDigit(chars[i]) ? 10 ** exponent++ : 0;
  }
  return places;
}

export function DigitRoller({ value, mode, part, seed = 1 }: DigitRollerProps) {
  const chars = value.split("");
  const places = placeValues(chars);

  return (
    <span className={s.roller} data-hp={part}>
      {chars.map((ch, i) => {
        if (!isDigit(ch)) {
          return (
            <span key={i} className={s.rollerChar}>
              {ch}
            </span>
          );
        }
        const digit = Number(ch);
        const strip = mode === "spin" ? spinStrip(seed * 31 + i) : ODO_STRIP;
        const length = mode === "spin" ? SPIN_STRIP_LENGTH : ODO_STRIP_LENGTH;
        const index = mode === "spin" ? 10 + digit : digit;
        return (
          <span key={i} className={s.rollerCol}>
            <span
              className={s.strip}
              data-strip=""
              data-place={places[i]}
              style={{ transform: `translateY(${(-index / length) * 100}%)` }}
            >
              {strip.map((n, j) => (
                <span key={j}>{n}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
