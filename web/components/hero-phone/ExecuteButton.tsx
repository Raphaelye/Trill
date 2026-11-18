import s from "./heroPhone.module.css";
import { cx } from "./cssVars";
import { DigitRoller } from "./DigitRoller";
import { CheckIcon } from "./icons";
import { COPY, PATHS, SVG_LENGTHS } from "./heroPhone.data";

/**
 * Layers: flight (entry) → squash (press) → shape (clip-path pill ↔ circle) with a gray
 * disabled base and a cyan layer revealed by a circular wipe. Labels, spinner, check
 * and particles sit above the shape.
 */
export function ExecuteButton({ count }: { count: number }) {
  return (
    <div className={s.btnFlight} data-hp="btn">
      <div className={s.layer} data-hp="btnSquash">
        <div className={s.btnShape} data-hp="btnShape">
          <div className={s.btnGray} />
          <div className={s.btnCyan} data-hp="btnCyan" />
        </div>

        <div className={s.btnLabels}>
          <span className={cx(s.btnLabel, s.btnLabelIdle, s.hidden)} data-hp="btnLabelIdle">
            {COPY.execute}
          </span>
          <span className={cx(s.btnLabel, s.btnLabelReady)} data-hp="btnLabelReady">
            <span className={s.textLine}>{COPY.executeReady.before}</span>
            <DigitRoller value={String(count)} mode="odo" part="btnCount" />
            <span className={s.textLine}>{COPY.executeReady.after}</span>
          </span>
          <span className={cx(s.btnLabel, s.hidden)} data-hp="btnLabelDone">
            <CheckIcon strokeWidth={2.2} />
            {COPY.orderPlaced}
          </span>
        </div>

        <svg className={cx(s.btnGlyph, s.hidden)} data-hp="btnSpinner" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <circle cx="16" cy="16" r="13" stroke="rgb(255 255 255 / 0.35)" strokeWidth="3" />
          <circle
            data-hp="btnArc"
            cx="16"
            cy="16"
            r="13"
            stroke="#ffffff"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={SVG_LENGTHS.spinner}
            strokeDashoffset={SVG_LENGTHS.spinner * 0.92}
            transform="rotate(-90 16 16)"
          />
        </svg>

        <svg className={cx(s.btnGlyph, s.hidden)} data-hp="btnCheck" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path
            data-hp="btnCheckPath"
            d="M8.5 16.8l5.2 5.2 9.8-10.6"
            stroke="#ffffff"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={SVG_LENGTHS.buttonCheck}
            strokeDashoffset={0}
          />
        </svg>

        <div className={s.btnBurst}>
          {Array.from({ length: PATHS.burst.count }, (_, i) => (
            <i key={i} className={cx(s.particle, s.hidden)} data-hp="particle" />
          ))}
        </div>
      </div>
    </div>
  );
}
