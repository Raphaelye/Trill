import s from "./heroPhone.module.css";
import { cx, vars } from "./cssVars";
import { COPY, LAYOUT } from "./heroPhone.data";

/** "Ctrl" + "V" keycaps. Each face presses down into its base. */
export function Keycap() {
  return (
    <div className={cx(s.keys, s.hidden)} data-hp="keys" style={vars({ x: LAYOUT.keys.x, y: LAYOUT.keys.y })}>
      {COPY.keys.map((label) => (
        <div key={label} className={s.key}>
          <div className={s.keyBase} />
          <div className={s.keyFace} data-hp="keyFace">
            {label}
          </div>
        </div>
      ))}
    </div>
  );
}
