"use client";

import Link from "next/link";
import { Fragment, useId, useMemo, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { DirectionTag } from "@/components/app/bits";
import { buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Popover } from "@/components/ui/Popover";
import {
  DEFAULT_FILTERS,
  JOURNAL_RANGES,
  LIVE_SCOPE,
  NOTE_MAX,
  journalView,
  type ChartView,
  type JournalData,
  type JournalFilters,
  type JournalView,
  type TradeRow,
} from "@/lib/app-data/journal";
import { saveTradeNote } from "@/lib/app-data/journalActions";
import { ROUTES, signalHref } from "@/lib/routes";
import s from "./Analytics.module.css";

/** Trades listed before "Show all": a desktop screen holds more than a phone. */
const PAGE_WIDE = 8;
const PAGE_NARROW = 5;
/** The sample journal's trades aren't signals; their "See the signal" opens the sample signal. */
const SAMPLE_SIGNAL = `${signalHref("s-1047")}?sample=live`;

/**
 * History › Analytics (Premium): the trader's journal of closed trades (design canvas, Analytics
 * and PhoneAnalytics). Every figure comes from journalView; this keeps the filters, the open row
 * and the notes. `live` is false for the sample journal, whose notes stay in the page. `header`
 * is History's title row, inside so it keeps the design's spacing.
 */
export function Analytics({ journal, live, header }: { journal: JournalData; live: boolean; header: ReactNode }) {
  const [filters, setFilters] = useState<JournalFilters>(DEFAULT_FILTERS);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const view = useMemo(() => journalView(journal, filters, notes), [journal, filters, notes]);

  const change = (next: Partial<JournalFilters>) => {
    setFilters((f) => ({ ...f, ...next }));
    setMore(false);
  };
  const pickScope = (scope: string) =>
    change({ scope, by: scope !== LIVE_SCOPE && filters.by === "account" ? "symbol" : filters.by });

  return (
    <div className={s.page}>
      {header}
      <div className={s.filters}>
        <div role="group" aria-label="Period" className={s.periods}>
          {JOURNAL_RANGES.map((days) => (
            <button
              key={days}
              type="button"
              className={s.period}
              aria-pressed={filters.range === days}
              onClick={() => change({ range: days })}
            >
              {days} days
            </button>
          ))}
        </div>
        <Popover
          triggerClassName={s.scope}
          label="Filter by account"
          align="start"
          trigger={
            <>
              <span className={s.scopeText}>{view.scopeLabel}</span>
              <Icon icon={ArrowDown01Icon} size={14} strokeWidth={2.2} />
            </>
          }
        >
          <div className={s.options}>
            {view.scopeOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                data-close=""
                className={s.option}
                aria-pressed={view.scopeLabel === option.label}
                onClick={() => pickScope(option.id)}
              >
                {option.label}
                {view.scopeLabel === option.label && <Icon icon={Tick02Icon} size={18} strokeWidth={2} />}
              </button>
            ))}
          </div>
        </Popover>
      </div>

      {view.empty ? (
        <section aria-labelledby="empty-title" className={`${s.card} ${s.empty}`}>
          <h2 id="empty-title" className={s.title}>
            {view.empty.title}
          </h2>
          <p className={s.muted}>{view.empty.text}</p>
          {view.empty.canStart && (
            <Link href={ROUTES.newSignal} className={buttonClass("primary", s.start)}>
              New signal
            </Link>
          )}
        </section>
      ) : (
        <>
          <TotalCard view={view} />
          <div className={s.pair}>
            <RiskCard risk={view.risk} />
            <RatioCard rr={view.rr} />
          </div>
          <GroupsCard view={view} by={filters.by} onBy={(by) => change({ by })} />
          <TradesCard
            view={view}
            show={filters.show}
            onShow={(show) => change({ show })}
            more={more}
            onMore={() => setMore((m) => !m)}
            open={open}
            onToggle={(id) => setOpen((o) => (o === id ? null : id))}
            live={live}
            onSaved={(id, text) => setNotes((n) => ({ ...n, [id]: text }))}
          />
        </>
      )}
    </div>
  );
}

function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className={s.segments}>
      {options.map((o) => (
        <button key={o.id} type="button" className={s.segment} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ─── Total R ─────────────────────────────────────────────────────────────────

function TotalCard({ view }: { view: JournalView }) {
  return (
    <section aria-labelledby="total-title" className={`${s.card} ${s.totalCard}`}>
      <div className={s.totalHead}>
        <h2 id="total-title" className={s.label}>
          Total R
        </h2>
        <p className={s.total}>{view.total}</p>
        <p className={s.muted}>
          {view.totalNote}
          {view.change && ` ${view.change}`}
        </p>
      </div>
      <div className={s.totalChart}>
        <h3 className={s.label}>Running total, trade by trade</h3>
        <RunningTotal chart={view.chart} />
      </div>
      <dl className={s.keys}>
        {view.keyRows.map((row) => (
          <div key={row.label} className={s.keyRow}>
            <dt>{row.label}</dt>
            <dd className={s.figure}>{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className={s.footnote}>
        1R is the amount you risked on a trade. A trade taken on several accounts counts once, at their average.
      </p>
    </section>
  );
}

/**
 * The running total as a line, each trade's R as a bar under it. Hover, tap or the arrow keys read
 * one trade; every trade is also a row under Trades, so nothing is only in the chart.
 */
function RunningTotal({ chart }: { chart: ChartView }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = chart.points.length;
  const at = hover !== null ? (chart.points[hover] ?? null) : null;
  const end = at ?? chart.points[n - 1];

  const onKeyDown = (event: KeyboardEvent) => {
    const move = (by: number) => {
      event.preventDefault();
      setHover((h) => Math.max(0, Math.min(n - 1, (h ?? n) + by)));
    };
    if (event.key === "ArrowLeft") move(-1);
    if (event.key === "ArrowRight") move(1);
    if (event.key === "Escape") setHover(null);
  };

  return (
    <div className={s.chart}>
      <div className={s.axis} aria-hidden="true">
        {chart.ticks.map((t) => (
          <span key={t.label} style={{ top: `calc(${t.at} * var(--line))` }}>
            {t.label}
          </span>
        ))}
        <span style={{ top: `calc(var(--band-top) + ${chart.barZero} * var(--band))` }}>0</span>
      </div>
      <div
        className={s.plot}
        tabIndex={0}
        role="group"
        aria-label="Running total in R, with each trade’s result below it. Use the left and right arrow keys to read each trade. Every trade is also listed under Trades."
        onKeyDown={onKeyDown}
        onMouseLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
      >
        {chart.ticks.map((t) => (
          <div key={t.label} aria-hidden="true" className={t.zero ? s.zeroRule : s.rule} style={{ top: `calc(${t.at} * var(--line))` }} />
        ))}
        <div aria-hidden="true" className={s.zeroRule} style={{ top: `calc(var(--band-top) + ${chart.barZero} * var(--band))` }} />
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className={s.line}>
          <path d={chart.areaPath} className={s.area} />
          <path d={chart.linePath} className={s.stroke} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className={s.eachTrade}>Each trade</span>
        <div className={s.columns}>
          {chart.bars.map((bar, i) => (
            <div
              key={i}
              className={s.column}
              data-on={hover === i ? "" : undefined}
              onPointerEnter={() => setHover(i)}
              onPointerDown={() => setHover(i)}
            >
              <div
                className={bar.won ? s.barWon : s.barLost}
                style={
                  bar.won
                    ? {
                        top: `calc(var(--band-top) + ${chart.barZero} * var(--band) - max(2px, ${bar.size} * var(--band)))`,
                        height: `max(2px, ${bar.size} * var(--band))`,
                      }
                    : {
                        top: `calc(var(--band-top) + ${chart.barZero} * var(--band) + 1px)`,
                        height: `max(2px, ${bar.size} * var(--band))`,
                      }
                }
              />
            </div>
          ))}
        </div>
        {end && <div aria-hidden="true" className={s.dot} style={{ left: `calc(${end.x}% - 6px)`, top: `calc(${end.y} * var(--line) - 6px)` }} />}
        {at && (
          <div
            role="status"
            className={s.tip}
            style={at.x < 50 ? { left: `calc(${at.x}% + 14px)` } : { right: `calc(${100 - at.x}% + 14px)` }}
          >
            <span className={s.tipName}>{at.tip.name}</span>
            <span className={s.tipLine}>
              <span aria-hidden="true" className={at.tip.won ? s.tipWon : s.tipLost} />
              <strong>{at.tip.r}</strong> this trade
            </span>
            <span className={s.tipLine}>
              <span aria-hidden="true" className={s.tipRun} />
              <strong>{at.tip.run}</strong> running total
            </span>
          </div>
        )}
      </div>
      <div className={s.dates} aria-hidden="true">
        {chart.dates.map((d) => (
          <span
            key={`${d.x}-${d.text}`}
            className={`${d.wide ? s.dateWide : ""} ${d.compact ? s.dateCompact : ""}`}
            style={d.atEnd ? { right: 0 } : { left: `${d.x}%`, transform: "translateX(-50%)" }}
          >
            {d.text}
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── Risk per trade, and planned against actual R:R ─────────────────────────

function RiskCard({ risk }: { risk: JournalView["risk"] }) {
  return (
    <section aria-labelledby="risk-title" className={`${s.card} ${s.half}`}>
      <h2 id="risk-title" className={s.title}>
        Risk per trade
      </h2>
      <p className={s.big}>
        {risk.average} <span className={s.bigNote}>on an average trade</span>
      </p>
      <p className={s.muted}>{risk.note}</p>
      <div className={s.tableEnd}>
        <table className={`${s.table} ${s.notNarrow}`}>
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Set to</th>
              <th scope="col">Average</th>
              <th scope="col">Of balance</th>
              <th scope="col">Largest</th>
            </tr>
          </thead>
          <tbody>
            {risk.rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{row.name}</th>
                <td>{row.set}</td>
                <td>{row.average}</td>
                <td>{row.pct}</td>
                <td>{row.largest}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className={`${s.table} ${s.narrowOnly}`}>
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Average</th>
              <th scope="col">Largest</th>
            </tr>
          </thead>
          <tbody>
            {risk.rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">
                  {row.name}
                  <span className={s.sub}>Set to {row.set}</span>
                </th>
                <td>
                  {row.average}
                  <span className={s.sub}>{row.pct}</span>
                </td>
                <td>{row.largest}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RatioCard({ rr }: { rr: JournalView["rr"] }) {
  return (
    <section aria-labelledby="rr-title" className={`${s.card} ${s.half}`}>
      <h2 id="rr-title" className={s.title}>
        Planned and actual R:R
      </h2>
      <dl className={s.ratios}>
        <div className={s.ratio}>
          <dt>Planned</dt>
          <dd aria-hidden="true" className={s.ratioTrack}>
            <div className={s.plannedBar} style={{ width: `${rr.plannedWidth}%` }} />
          </dd>
          <dd className={s.figure}>{rr.planned}</dd>
        </div>
        <div className={s.ratio}>
          <dt>Actual, when won</dt>
          <dd aria-hidden="true" className={s.ratioTrack}>
            <div className={s.actualBar} style={{ width: `${rr.actualWidth}%` }} />
          </dd>
          <dd className={s.figure}>{rr.actual}</dd>
        </div>
      </dl>
      <div className={s.tableEnd}>
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">Closed by</th>
              <th scope="col">Trades</th>
              <th scope="col">Planned R:R</th>
              <th scope="col">Average</th>
              <th scope="col">Total R</th>
            </tr>
          </thead>
          <tbody>
            {rr.closings.map((c) => (
              <tr key={c.name}>
                <th scope="row">{c.name}</th>
                <td>{c.n}</td>
                <td>{c.planned}</td>
                <td>{c.average}</td>
                <td className={`${s.medium} ${c.positive ? s.won : s.lost}`}>{c.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ─── Where the R came from ───────────────────────────────────────────────────

function GroupsCard({
  view,
  by,
  onBy,
}: {
  view: JournalView;
  by: JournalFilters["by"];
  onBy: (by: JournalFilters["by"]) => void;
}) {
  const current = view.byOptions.some((o) => o.id === by) ? by : "symbol";
  const bar = (g: JournalView["groups"]["rows"][number]) => (
    <div aria-hidden="true" className={s.groupTrack}>
      <div className={s.origin} style={{ left: `calc(${g.origin}% - 0.5px)` }} />
      <div
        className={g.positive ? s.groupWon : s.groupLost}
        style={g.positive ? { left: `${g.origin}%`, width: `${g.size}%` } : { right: `${100 - g.origin}%`, width: `${g.size}%` }}
      />
    </div>
  );
  return (
    <section aria-labelledby="by-title" className={`${s.card} ${s.groups}`}>
      <div className={s.cardHead}>
        <h2 id="by-title" className={s.title}>
          Where your biggest RR came from
        </h2>
        <Segments label="Group trades by" options={view.byOptions} value={current} onChange={onBy} />
      </div>
      <div className={`${s.scroll} ${s.notNarrow}`}>
        <table className={`${s.table} ${s.groupTable}`}>
          <thead>
            <tr>
              <th scope="col">{view.groups.head}</th>
              <th scope="col">Won</th>
              <th scope="col">Planned R:R</th>
              <th scope="col">Average trade</th>
              <td />
              <th scope="col">Total R</th>
              <th scope="col">Money</th>
            </tr>
          </thead>
          <tbody>
            {view.groups.rows.map((g) => (
              <tr key={g.name}>
                <th scope="row" className={s.groupName}>
                  {g.name}
                  {g.sub && <span className={s.sub}>{g.sub}</span>}
                </th>
                <td>{g.won}</td>
                <td>{g.planned}</td>
                <td>{g.average}</td>
                <td className={s.barCell}>{bar(g)}</td>
                <td className={`${s.strong} ${g.positive ? s.won : s.lost}`}>{g.total}</td>
                <td>{g.money}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={`${s.groupList} ${s.narrowOnly}`}>
        {view.groups.rows.map((g) => (
          <li key={g.name} className={s.groupItem}>
            <div className={s.groupLine}>
              <span className={s.stack}>
                <span className={s.groupName}>{g.name}</span>
                <span className={s.subLine}>Won {g.won}</span>
                {g.sub && <span className={s.subLine}>{g.sub}</span>}
              </span>
              <span className={`${s.stack} ${s.end}`}>
                <span className={`${s.strong} ${g.positive ? s.won : s.lost}`}>{g.total}</span>
                <span className={s.subLine}>{g.money}</span>
              </span>
            </div>
            {bar(g)}
          </li>
        ))}
      </ul>
      {view.groups.note && <p className={s.footnote}>{view.groups.note}</p>}
    </section>
  );
}

// ─── The journal ─────────────────────────────────────────────────────────────

function TradesCard({
  view,
  show,
  onShow,
  more,
  onMore,
  open,
  onToggle,
  live,
  onSaved,
}: {
  view: JournalView;
  show: JournalFilters["show"];
  onShow: (show: JournalFilters["show"]) => void;
  more: boolean;
  onMore: () => void;
  open: string | null;
  onToggle: (id: string) => void;
  live: boolean;
  onSaved: (id: string, text: string) => void;
}) {
  const { rows, counts } = view.trades;
  const shows = [
    { id: "all" as const, label: `All ${counts.all}` },
    { id: "won" as const, label: `Won ${counts.won}` },
    { id: "lost" as const, label: `Lost ${counts.lost}` },
  ];
  const moreButton = (page: number, className: string) =>
    rows.length > page && (
      <button type="button" className={`${s.more} ${className}`} onClick={onMore}>
        {more ? "Show fewer" : `Show all ${rows.length}`}
      </button>
    );

  return (
    <section aria-labelledby="trades-title" className={`${s.card} ${s.trades}`}>
      <div className={s.cardHead}>
        <h2 id="trades-title" className={s.title}>
          Trades
        </h2>
        <Segments label="Show" options={shows} value={show} onChange={onShow} />
      </div>

      <div className={`${s.scroll} ${s.wideOnly}`}>
        <table className={`${s.table} ${s.tradeTable}`}>
          <thead>
            <tr>
              <th scope="col" className={s.colClosed}>Closed</th>
              <th scope="col" className={`${s.colTrade} ${s.left}`}>Trade</th>
              <th scope="col" className={s.colResult}>Result</th>
              <th scope="col" className={s.colRisked}>Risked</th>
              <th scope="col" className={s.colPlanned}>Planned R:R</th>
              <th scope="col" className={s.colBy}>Closed by</th>
              <th scope="col" className={s.colHeld}>Held</th>
              <th scope="col" className={`${s.colNote} ${s.left}`}>Note</th>
              <th scope="col" className={s.colToggle}>
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, more ? undefined : PAGE_WIDE).map((t) => {
              const isOpen = open === t.id;
              return (
                <Fragment key={t.id}>
                  <tr className={s.tradeRow}>
                    <th scope="row">
                      {t.closedDay}
                      <span className={s.sub}>{t.closedTime}</span>
                    </th>
                    <td className={s.left}>
                      <span className={s.tradeName}>
                        <span className={s.symbol}>{t.symbol}</span>
                        <DirectionTag direction={t.direction} />
                        <span className={s.subInline}>{t.timeframe}</span>
                      </span>
                    </td>
                    <td>
                      <span className={`${s.strong} ${t.won ? s.won : s.lost}`}>{t.r}</span>
                      <span className={s.sub}>{t.money}</span>
                    </td>
                    <td>
                      {t.risk}
                      <span className={s.sub}>{t.riskPct}</span>
                    </td>
                    <td>{t.planned}</td>
                    <td>{t.closedBy}</td>
                    <td>{t.held}</td>
                    <td className={`${s.left} ${s.noteCell}`}>
                      {!isOpen &&
                        (t.note ? (
                          <span className={s.clamp}>{t.note}</span>
                        ) : (
                          <button type="button" className={s.addNote} onClick={() => onToggle(t.id)} aria-label={`Add a note. ${t.label}`}>
                            Add a note
                          </button>
                        ))}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={s.toggle}
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? "Hide" : "Show"} details of ${t.label}`}
                        onClick={() => onToggle(t.id)}
                      >
                        <Icon icon={ArrowDown01Icon} size={16} strokeWidth={2.2} className={isOpen ? s.flipped : undefined} />
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className={s.detailRow}>
                      <td colSpan={9}>
                        <div className={s.detail}>
                          <Levels row={t} />
                          <Legs row={t} />
                          <NoteField row={t} live={live} onSaved={onSaved} />
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className={`${s.tradeList} ${s.narrowList}`}>
        {rows.slice(0, more ? undefined : PAGE_NARROW).map((t) => {
          const isOpen = open === t.id;
          return (
            <li key={t.id} className={s.tradeItem}>
              <button type="button" className={s.tradeButton} aria-expanded={isOpen} onClick={() => onToggle(t.id)}>
                <span className={s.stack}>
                  <span className={s.tradeName}>
                    <span className={s.symbol}>{t.symbol}</span>
                    <DirectionTag direction={t.direction} />
                  </span>
                  <span className={s.subLine}>
                    {t.closedDay} · {t.how}
                  </span>
                </span>
                <span className={`${s.stack} ${s.end}`}>
                  <span className={`${s.strong} ${t.won ? s.won : s.lost}`}>{t.r}</span>
                  <span className={s.subLine}>{t.money}</span>
                </span>
                <Icon icon={ArrowDown01Icon} size={16} strokeWidth={2.2} className={isOpen ? s.flipped : undefined} />
              </button>
              {isOpen && (
                <div className={s.panel}>
                  <dl className={s.facts}>
                    <div>
                      <dt>Risked</dt>
                      <dd>
                        {t.risk}
                        {t.riskPct && ` · ${t.riskPct}`}
                      </dd>
                    </div>
                    <div>
                      <dt>Planned R:R</dt>
                      <dd>{t.planned}</dd>
                    </div>
                    <div>
                      <dt>Opened</dt>
                      <dd>{t.opened}</dd>
                    </div>
                    <div>
                      <dt>Held</dt>
                      <dd>{t.held}</dd>
                    </div>
                  </dl>
                  <Levels row={t} />
                  <Legs row={t} />
                  <NoteField row={t} live={live} onSaved={onSaved} />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {rows.length === 0 && <p className={s.muted}>None in this period.</p>}
      {moreButton(PAGE_WIDE, s.wideOnly)}
      {moreButton(PAGE_NARROW, s.narrowList)}
    </section>
  );
}

function Levels({ row }: { row: TradeRow }) {
  return (
    <div className={s.block}>
      <h4 className={s.blockTitle}>Levels</h4>
      <dl className={s.lines}>
        {row.levels.map((l) => (
          <div key={l.label} className={s.levelLine}>
            <dt>{l.label}</dt>
            <dd className={s.figure}>{l.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Legs({ row }: { row: TradeRow }) {
  return (
    <div className={s.block}>
      <h4 className={s.blockTitle}>Accounts</h4>
      <ul className={s.lines}>
        {row.legs.map((l, i) => (
          <li key={`${l.name}-${i}`} className={s.legLine}>
            <span className={s.stack}>
              <span className={s.legName}>{l.name}</span>
              <span className={s.subLine}>{l.risk}</span>
            </span>
            <span className={`${s.stack} ${s.end}`}>
              <span className={`${s.strong} ${l.won ? s.won : s.lost}`}>{l.r}</span>
              <span className={s.subLine}>{l.money}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoteField({ row, live, onSaved }: { row: TradeRow; live: boolean; onSaved: (id: string, text: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(row.note);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const changed = draft.trim() !== row.note;

  const save = () =>
    startSaving(async () => {
      if (!live) {
        onSaved(row.id, draft.trim());
        setStatus({ ok: true, text: "Note saved" });
        return;
      }
      const result = await saveTradeNote(row.id, draft);
      if (result.ok) {
        onSaved(row.id, result.value);
        setDraft(result.value);
        setStatus({ ok: true, text: "Note saved" });
      } else {
        setStatus({ ok: false, text: result.message });
      }
    });

  return (
    <div className={s.noteBlock}>
      <label htmlFor={id} className={s.blockTitle}>
        Note
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={NOTE_MAX}
        className={s.textarea}
        placeholder="What did you see, and what would you do again?"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setStatus(null);
        }}
      />
      <div className={s.noteActions}>
        {changed && (
          <button type="button" className={s.save} onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save note"}
          </button>
        )}
        {status && (
          <span role={status.ok ? "status" : "alert"} className={status.ok ? s.subLine : s.error}>
            {status.text}
          </span>
        )}
        <Link href={live ? signalHref(row.id) : SAMPLE_SIGNAL} className={s.signalLink}>
          See the signal
        </Link>
      </div>
    </div>
  );
}
