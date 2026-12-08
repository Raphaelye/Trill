import Image from "next/image";
import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
  ChartCandlestickIcon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { CONNECTION_LABEL, EXECUTION_LABEL } from "@/lib/app-data/derive";
import type { ConnectionStatus } from "@/lib/domain/accounts";
import { DIRECTION_LABEL, type Direction } from "@/lib/domain/direction";
import type { ExecutionStatus } from "@/lib/domain/executions";
import s from "./bits.module.css";

/** Small shared marks of the signed-in app, drawn as on the design canvas. */

const STATUS_TONE: Record<ConnectionStatus, string> = {
  online: s.toneOn,
  connecting: s.toneNeutral,
  idle: s.toneIdle,
  offline: s.toneNeutral,
  auth_failed: s.toneProblem,
};

export function StatusPill({
  status,
  small = false,
  label,
}: {
  status: ConnectionStatus;
  small?: boolean;
  /** In place of the status's own word, e.g. "Starting" for an idle account started for a signal. */
  label?: string;
}) {
  return (
    <span className={`${s.status} ${STATUS_TONE[status]} ${small ? s.small : ""}`}>
      <span className={s.statusDot} aria-hidden="true" />
      {label ?? CONNECTION_LABEL[status]}
    </span>
  );
}

export function DirectionTag({
  direction,
  withIcon = false,
  small = false,
}: {
  direction: Direction;
  withIcon?: boolean;
  small?: boolean;
}) {
  return (
    <span
      className={`${s.direction} ${direction === "long" ? s.long : s.short} ${small ? s.small : ""} ${withIcon ? s.withIcon : ""}`}
    >
      {withIcon && (
        <Icon
          icon={direction === "long" ? ArrowUpRight01Icon : ArrowDownRight01Icon}
          size={14}
          strokeWidth={2.4}
        />
      )}
      {DIRECTION_LABEL[direction]}
    </span>
  );
}

const OUTCOME_TONE: Record<ExecutionStatus, string> = {
  queued: s.outcomeNeutral,
  placing: s.outcomeNeutral,
  delayed: s.outcomeNeutral,
  placed: s.outcomePlaced,
  filled: s.outcomeFilled,
  skipped: s.outcomeNeutral,
  failed: s.outcomeProblem,
  unconfirmed: s.outcomeProblem,
};

/** Statuses still on their way to the broker: their chip carries a slow pulse. */
const LIVE: ReadonlySet<ExecutionStatus> = new Set(["queued", "placing", "delayed"]);

/** One account's outcome on a signal: "FTMO Challenge · Placed", or the bare status. */
export function OutcomeChip({ status, account }: { status: ExecutionStatus; account?: string }) {
  return (
    <span className={`${s.outcome} ${OUTCOME_TONE[status]}`}>
      {LIVE.has(status) && <span className={s.liveDot} aria-hidden="true" />}
      {account ? (
        <>
          {account} <span className={s.outcomeStatus}>· {EXECUTION_LABEL[status]}</span>
        </>
      ) : (
        EXECUTION_LABEL[status]
      )}
    </span>
  );
}

export function DemoTag() {
  return <span className={s.demo}>Demo</span>;
}

/** The trader switched the account off: never offered for signals until switched back on. */
export function DisabledTag() {
  return <span className={s.demo}>Disabled</span>;
}

/** A thin bar at the true ratio. Decorative: the figures beside it carry the meaning. */
export function Meter({ value, max, tone = "ink" }: { value: number; max: number; tone?: "ink" | "cyan" }) {
  const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  return (
    <span className={s.meter} aria-hidden="true">
      {ratio > 0 && (
        <span
          className={`${s.meterFill} ${tone === "cyan" ? s.meterCyan : ""}`}
          style={{ width: `${(ratio * 100).toFixed(1)}%` }}
        />
      )}
    </span>
  );
}

/** The chart a signal was read from, cropped to its levels; candles when there is no image. */
export function ChartThumb({ src, size = "row" }: { src: string | null; size?: "row" | "table" }) {
  const box = size === "table" ? { width: 56, height: 72 } : { width: 44, height: 56 };
  if (!src) {
    return (
      <span className={`${s.thumb} ${s.thumbEmpty}`} style={box} aria-hidden="true">
        <Icon icon={ChartCandlestickIcon} size={size === "table" ? 22 : 18} />
      </span>
    );
  }
  return <Image className={s.thumb} src={src} alt="" width={box.width} height={box.height} sizes={`${box.width}px`} />;
}
