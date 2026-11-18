import Image from "next/image";
import s from "./heroPhone.module.css";
import { cx, vars } from "./cssVars";
import { AccountCard } from "./AccountCard";
import { ChartCard } from "./ChartCard";
import { ExecuteButton } from "./ExecuteButton";
import { ImageIcon } from "./icons";
import { MetricPill } from "./MetricPill";
import { Stopwatch } from "./Stopwatch";
import {
  ACCOUNTS,
  COPY,
  DATASETS,
  LAYOUT,
  LEVEL_ORDER,
  stopwatchSecondsAt,
  TIMING,
  type Direction,
} from "./heroPhone.data";

const STATIC_TIME = TIMING.labels[TIMING.handoffLabel];
const SELECTED_COUNT = ACCOUNTS.filter((a) => a.selected).length;

/** Everything inside the screen glass. Renders the static reference frame. */
export function PhoneScreen({ direction }: { direction: Direction }) {
  const data = DATASETS[direction];
  const zone = LAYOUT.zone;

  return (
    <div className={s.screen} data-hp="screen">
      <div className={s.logo} aria-hidden="true">
        <Image
          className={s.logoMark}
          src="/hero/logo.png"
          width={470}
          height={333}
          sizes="64px"
          alt=""
          loading="eager"
          draggable={false}
        />
        <span className={s.logoName}>Trill</span>
      </div>
      <Stopwatch seconds={stopwatchSecondsAt(STATIC_TIME)} />

      {/* Outside the content layer so the reset reveal can overlap the swipe-up. */}
      <div className={cx(s.zone, s.hidden)} data-hp="zone">
        <div className={s.zoneInner} data-hp="zoneInner">
          <svg
            className={s.zoneDashed}
            data-hp="zoneDashed"
            viewBox={`0 0 ${zone.width} ${zone.height}`}
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="0.9"
              y="0.9"
              width={zone.width - 1.8}
              height={zone.height - 1.8}
              rx={zone.radius - 0.9}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeDasharray="7 6"
            />
          </svg>
          <div className={cx(s.zoneSolid, s.hidden)} data-hp="zoneSolid" />
          <div className={s.zoneHint} data-hp="zoneHint">
            <div className={s.zoneIconWrap}>
              <div className={s.zonePulse} data-hp="zonePulse" />
              <div className={s.zoneIcon}>
                <ImageIcon />
              </div>
            </div>
            <span className={s.zoneText}>{COPY.zoneHint}</span>
          </div>
        </div>
      </div>

      <div className={s.layer} data-hp="content">
        <ChartCard direction={direction} />

        <span
          className={cx(s.sectionLabel, s.metricsLabel)}
          data-hp="metricsLabel"
          style={vars({ x: LAYOUT.metricsLabel.x, y: LAYOUT.metricsLabel.y })}
        >
          {COPY.metrics}
        </span>
        {LEVEL_ORDER.map((level) => (
          <MetricPill key={level} level={level} value={data.values[level]} />
        ))}

        <span
          className={cx(s.sectionLabel, s.accountsLabel)}
          data-hp="accountsLabel"
          style={vars({ x: LAYOUT.accountsLabel.x, y: LAYOUT.accountsLabel.y })}
        >
          {COPY.accounts}
        </span>
        {ACCOUNTS.map((account) => (
          <AccountCard key={account.id} account={account} />
        ))}

        <ExecuteButton count={SELECTED_COUNT} />
      </div>

      <div className={cx(s.revealRing, s.hidden)} data-hp="revealRing" />
      <div className={cx(s.home, s.hidden)} data-hp="home" />
      <div className={s.island} />
    </div>
  );
}
