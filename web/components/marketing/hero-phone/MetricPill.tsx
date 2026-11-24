import s from "./heroPhone.module.css";
import { cx, vars } from "./cssVars";
import { DigitRoller } from "./DigitRoller";
import { CheckIcon, PencilIcon } from "./icons";
import { LAYOUT, LEVEL_LABEL, type LevelKey } from "./heroPhone.data";

const SEED: Record<LevelKey, number> = { entry: 3, sl: 7, tp: 11 };

/** Layers: flight (arc, scale, rotation) → squash → lift (hover) → pill. */
export function MetricPill({ level, value }: { level: LevelKey; value: string }) {
  const pos = LAYOUT.pills[level];
  return (
    <div className={s.pillFlight} data-hp={`pill-${level}`} style={vars({ x: pos.x, y: pos.y })}>
      <div className={s.layer} data-hp={`pillSquash-${level}`}>
        <div className={s.layer} data-hp={`pillLift-${level}`}>
          <div className={cx(s.pillShadow, s.hidden)} data-hp={`pillShadow-${level}`} />
          <div className={cx(s.pillRipple, s.hidden)} data-hp={`pillRipple-${level}`} />
          <div className={s.pill}>
            <span className={s.textLine}>{`${LEVEL_LABEL[level]}: `}</span>
            <DigitRoller value={value} mode="spin" part={`pillDigits-${level}`} seed={SEED[level]} />
            {level !== "entry" && (
              <span
                className={cx(s.pillDot, level === "sl" ? s.dotLoss : s.dotProfit)}
                data-hp={`pillDot-${level}`}
              />
            )}
            {level === "sl" && <PencilIcon className={cx(s.pillPencil, s.hidden)} data-hp="pillPencil" />}
          </div>
          <span className={cx(s.pillBadge, s.hidden)} data-hp={`pillBadge-${level}`}>
            <CheckIcon strokeWidth={2.6} />
          </span>
        </div>
      </div>
    </div>
  );
}
