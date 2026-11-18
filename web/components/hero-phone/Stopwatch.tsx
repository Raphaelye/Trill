import s from "./heroPhone.module.css";
import { cx } from "./cssVars";
import { DigitRoller } from "./DigitRoller";
import { StopwatchIcon } from "./icons";

/** Time-to-trade chip. Seconds roll like an odometer; it ends near 00:38. */
export function Stopwatch({ seconds }: { seconds: number }) {
  const value = String(Math.floor(seconds)).padStart(2, "0");
  return (
    <div className={s.stopwatch} data-hp="stopwatch">
      <span className={cx(s.stopwatchTint, s.hidden)} data-hp="stopwatchTint" />
      <StopwatchIcon className={s.stopwatchIcon} />
      <span className={s.stopwatchText}>
        <span className={s.textLine}>00:</span>
        <DigitRoller value={value} mode="odo" part="stopwatchDigits" />
      </span>
    </div>
  );
}
