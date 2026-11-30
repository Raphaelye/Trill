import Link from "next/link";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { ChartThumb, DirectionTag, OutcomeChip } from "@/components/app/bits";
import { Icon } from "@/components/ui/Icon";
import type { SignalRow } from "@/lib/app-data/rows";
import s from "./SignalLists.module.css";

/**
 * Signals as a wide table (desktop dashboard and History) and as two-line rows (phones).
 * Each row opens the signal through the link on its symbol, stretched over the whole row, so a
 * screen reader hears the symbol as the link and the rest as plain text.
 */

export function SignalTable({
  rows,
  head = true,
}: {
  rows: readonly SignalRow[];
  /** Column labels; History shows them over its first day group only. */
  head?: boolean;
}) {
  return (
    <div className={s.tableCard}>
      <div className={s.table}>
        {head && (
          <div className={`${s.tr} ${s.thead}`} aria-hidden="true">
            <span />
            <span>Signal</span>
            <span>Levels</span>
            <span className={s.num}>R:R</span>
            <span>Accounts</span>
            <span className={s.num}>Risk</span>
            <span>When</span>
            <span />
          </div>
        )}
        <ul className={s.tbody}>
          {rows.map((row) => (
            <li key={row.id} className={`${s.tr} ${s.row}`}>
              <ChartThumb src={row.imageUrl} size="table" />
              <div className={s.signalCell}>
                <Link href={row.href} className={s.rowLink}>
                  <span className={s.symbol}>{row.symbol}</span>
                  {row.timeframe && <span className={s.tf}>{row.timeframe}</span>}
                </Link>
                <DirectionTag direction={row.direction} withIcon />
              </div>
              <dl className={s.levels}>
                <dt>Entry</dt>
                <dd>{row.entry}</dd>
                <dt>SL</dt>
                <dd>{row.stopLoss}</dd>
                <dt>TP</dt>
                <dd>{row.takeProfit}</dd>
              </dl>
              <span className={`${s.figure} ${s.num}`}>
                <span className="sr-only">R:R </span>
                {row.riskReward}
              </span>
              <div className={s.accountsCell}>
                <div className={s.chips}>
                  {row.results.map((r) => (
                    <OutcomeChip key={r.accountId} account={r.account} status={r.status} />
                  ))}
                </div>
                {row.note && <p className={`${s.note} ${row.note.problem ? s.problem : ""}`}>{row.note.text}</p>}
              </div>
              <span className={`${s.figure} ${s.num}`}>
                <span className="sr-only">Risk </span>
                {row.risk}
              </span>
              <span className={s.when}>{row.when}</span>
              <span className={s.chevron}>
                <Icon icon={ArrowRight01Icon} size={18} strokeWidth={2} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function SignalList({
  rows,
  time = "when",
}: {
  rows: readonly SignalRow[];
  /** "when": day over time (dashboard). "time": the time and a chevron (History, grouped by day). */
  time?: "when" | "time";
}) {
  return (
    <ul className={s.listCard}>
      {rows.map((row) => (
        <li key={row.id} className={s.listRow}>
          <ChartThumb src={row.imageUrl} />
          <div className={s.listMain}>
            <span className={s.listTitle}>
              <Link href={row.href} className={s.rowLink}>
                <span className={s.listSymbol}>{row.symbol}</span>
              </Link>
              {row.timeframe && <span className={s.listTf}>{row.timeframe}</span>}
              <DirectionTag direction={row.direction} small />
            </span>
            <span className={`${s.listSummary} ${row.attention ? s.problem : ""}`}>{row.summary}</span>
          </div>
          {time === "when" ? (
            <span className={s.listWhen}>
              <span>{row.day}</span>
              <span className={s.mono}>{row.time}</span>
            </span>
          ) : (
            <span className={`${s.listTime} ${s.mono}`}>
              {row.rowTime}
              <Icon icon={ArrowRight01Icon} size={16} strokeWidth={2} className={s.listChevron} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
