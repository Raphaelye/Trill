import s from "./heroPhone.module.css";
import { cx, vars } from "./cssVars";
import { DigitRoller } from "./DigitRoller";
import { FilledIcon } from "./icons";
import { COPY, LAYOUT, SVG_LENGTHS, type Account } from "./heroPhone.data";

const CHECK_PATH = "M6.3 10.8l2.9 2.8 5.6-6";

function CheckCircle({ id, selected }: { id: string; selected: boolean }) {
  return (
    <svg className={s.check} viewBox="0 0 21 21" fill="none" aria-hidden="true">
      <g className={selected ? s.hidden : undefined} data-hp={`chkGray-${id}`}>
        <circle cx="10.5" cy="10.5" r="9.5" stroke="#868686" strokeWidth="1.3" />
        <path d={CHECK_PATH} stroke="#868686" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <circle className={s.hidden} data-hp={`chkFill-${id}`} cx="10.5" cy="10.5" r="9.5" fill="#22b8e0" />
      <circle
        className={selected ? undefined : s.hidden}
        data-hp={`chkCircle-${id}`}
        cx="10.5"
        cy="10.5"
        r="9.5"
        stroke="#22b8e0"
        strokeWidth="1.5"
        strokeDasharray={SVG_LENGTHS.checkCircle}
        strokeDashoffset={0}
        transform="rotate(-90 10.5 10.5)"
      />
      <path
        className={s.hidden}
        data-hp={`chkMarkWhite-${id}`}
        d={CHECK_PATH}
        stroke="#ffffff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={SVG_LENGTHS.checkMark}
        strokeDashoffset={0}
      />
      <path
        className={selected ? undefined : s.hidden}
        data-hp={`chkMarkCyan-${id}`}
        d={CHECK_PATH}
        stroke="#22b8e0"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Layers: flight (drop in) → squash (landing, press) → dim → card. */
export function AccountCard({ account }: { account: Account }) {
  const { id } = account;
  const pos = LAYOUT.cards[id];
  return (
    <div className={s.acctFlight} data-hp={`acct-${id}`} style={vars({ x: pos.x, y: pos.y })}>
      <div className={s.layer} data-hp={`acctSquash-${id}`}>
        <div className={cx(s.layer, s.acctDim)} data-hp={`acctDim-${id}`} data-dim={!account.selected}>
          <div className={s.acct}>
            <div className={cx(s.acctRing, s.hidden)} data-hp={`acctRing-${id}`} />
            <span className={s.acctName}>{account.name}</span>
            <CheckCircle id={id} selected={account.selected} />
            <span className={s.acctLots}>
              <DigitRoller value={account.lots} mode="odo" part={`lots-${id}`} />
              <span className={s.textLine}>{" Lots"}</span>
            </span>
            <span className={s.acctMeta} data-hp={`acctMeta-${id}`}>
              <span>Risk: {account.risk}</span>
              <span>SL: {account.slCash}</span>
            </span>
            <span className={cx(s.acctFilled, s.hidden)} data-hp={`acctFilled-${id}`}>
              <FilledIcon />
              {COPY.filled}
              <span className={s.acctFillTime}>{COPY.fillTime}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
