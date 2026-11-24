import s from "./heroPhone.module.css";
import { cx } from "./cssVars";

/**
 * Pointer traced from the arrow in the previous (TradeSnap) logo icon (assets/logo-icon.png),
 * with the logo's three "click" ticks. The tip is at (0, 0).
 */
const ARROW = "M0 0L33 17.5L21 22.5L28.5 34L24 37.5L15.5 26L9 37.5Z";

/** Layers: handoff fade → move (x, y) → press (scale about the tip). */
export function Cursor() {
  return (
    <div className={cx(s.cursorHandoff, s.hidden)} data-hp="cursorHandoff">
      <div className={cx(s.cursor, s.hidden)} data-hp="cursor">
        <div className={s.cursorPress} data-hp="cursorPress">
          <svg className={s.cursorSvg} viewBox="-1.5 -1.5 36 41" aria-hidden="true">
            <g className={s.hidden} data-hp="cursorTicks" stroke="#22b8e0" strokeWidth="3.6" strokeLinecap="round">
              <path d="M9.5 -15.5L10.5 -7.5" />
              <path d="M21.5 -3.5L29.5 -13.5" />
              <path d="M27 6H39" />
            </g>
            <path d={ARROW} fill="#13181f" stroke="#ffffff" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    </div>
  );
}
