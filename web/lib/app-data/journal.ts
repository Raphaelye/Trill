import { DIRECTION_LABEL, type Direction } from "@/lib/domain/direction";
import { CLOSE_REASON_LABEL, type CloseReason } from "@/lib/domain/trades";
import { formatMoney, formatPrice } from "@/lib/format";

/**
 * Trade analytics, the trader's journal (Premium; design canvas "History · trade analytics").
 * The data a page loads (JournalData) and every figure the screen shows, worked out from it for
 * the period, account and grouping picked. Pure and safe in the browser: the filters change on
 * the client, so the figures are worked out there.
 *
 * The rules (agreed on the canvas, 2026-12-17):
 * - R is a trade's result after commission and swap, divided by the money risked on it.
 * - A trade taken on several accounts counts once, at the average of their R.
 * - Demo accounts never join live totals: "Live accounts" is every account but the demo ones.
 * - Only closed trades that Trill placed. Under FEW trades, counts instead of percentages.
 */

export type JournalRange = 7 | 30 | 90;
export const JOURNAL_RANGES: readonly JournalRange[] = [7, 30, 90];
/** "live", or one account's ID. */
export type JournalScope = string;
export const LIVE_SCOPE = "live";
export type JournalGroupBy = "symbol" | "direction" | "day" | "account";
export type JournalShow = "all" | "won" | "lost";

export interface JournalFilters {
  range: JournalRange;
  scope: JournalScope;
  by: JournalGroupBy;
  show: JournalShow;
}

export const DEFAULT_FILTERS: JournalFilters = { range: 30, scope: LIVE_SCOPE, by: "symbol", show: "all" };

/** How far back a page loads closed trades: the longest period and the one before it. */
export const JOURNAL_DAYS = 180;
/** The longest note on a trade, in characters. */
export const NOTE_MAX = 2000;
/** Fewer closed trades than this show counts rather than percentages, and no comparison. */
const FEW = 10;

export interface JournalAccount {
  id: string;
  label: string;
  isDemo: boolean;
  /** The risk per trade it is set to now, in percent. */
  riskPct: number;
}

/** One account's order for a trade. */
export interface JournalLeg {
  /** Null once the account was deleted; its label stays. */
  accountId: string | null;
  accountLabel: string;
  isDemo: boolean;
  currency: string;
  /** The money the order risked, sized when it was sent. */
  riskAmount: number;
  /** The balance it was sized on; null for orders sent before Trill kept it. */
  balanceAtSend: number | null;
  state: "open" | "closed";
  /** ISO 8601. */
  openedAt: string;
  closedAt: string | null;
  closePrice: number | null;
  closeReason: CloseReason | null;
  /** Profit after commission and swap; null while open. */
  result: number | null;
}

/** One signal and its orders that reached a position. */
export interface JournalTrade {
  signalId: string;
  symbol: string;
  direction: Direction;
  timeframe: string | null;
  priceDigits: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  note: string;
  legs: JournalLeg[];
}

export interface JournalData {
  /** ISO 8601: periods are counted back from here. */
  now: string;
  /** Dates and times show in this zone on the server and in the browser alike. */
  timeZone: string;
  accounts: JournalAccount[];
  /** Newest first. */
  trades: JournalTrade[];
}

// ─── Formatting ──────────────────────────────────────────────────────────────

const MINUS = "\u2212";

function signed(n: number, text: string): string {
  const zero = Number(text.replace(/[^0-9.]/g, "")) === 0;
  return (zero ? "" : n > 0 ? "+" : MINUS) + text;
}

/** +2.3R, −1.0R, 0.0R. */
export function formatR(n: number, decimals = 1): string {
  return signed(n, `${Math.abs(n).toFixed(decimals)}R`);
}

const money = (n: number, currency: string) => formatMoney(Math.abs(n), currency);
const netMoney = (n: number, currency: string) => signed(n, money(n, currency));

type Formatters = Record<"time" | "weekday" | "weekdayShort", Intl.DateTimeFormat> & { dayMonth: { format(d: Date): string } };
const zones = new Map<string, Formatters>();

function formattersFor(timeZone: string): Formatters {
  let f = zones.get(timeZone);
  if (!f) {
    f = {
      dayMonth: dayMonthIn(timeZone),
      time: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }),
      weekday: new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone }),
      weekdayShort: new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone }),
    };
    zones.set(timeZone, f);
  }
  return f;
}

/** "9 Dec", "30 Sep": en-GB, but with three-letter months throughout ("Sept" otherwise). */
function dayMonthIn(timeZone: string): { format(d: Date): string } {
  const f = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone });
  return { format: (d) => f.format(d).replace("Sept", "Sep") };
}

/** 45 min, 3 h 12 min, 2 d 4 h. */
export function formatHeld(openedAt: Date, closedAt: Date): string {
  const minutes = Math.max(0, Math.round((closedAt.getTime() - openedAt.getTime()) / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days) return `${days} d ${hours} h`;
  if (hours) return `${hours} h ${minutes % 60} min`;
  return `${minutes} min`;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const sum = <T>(list: readonly T[], of: (x: T) => number) => list.reduce((t, x) => t + of(x), 0);
const mean = <T>(list: readonly T[], of: (x: T) => number) => (list.length ? sum(list, of) / list.length : 0);

/** The one currency shared by every leg, or null when they mix (money can't be added across them). */
function currencyOf(legs: readonly { currency: string }[]): string | null {
  const set = new Set(legs.map((l) => l.currency).filter(Boolean));
  return set.size === 1 ? [...set][0] : null;
}

// ─── Closed trades in scope ──────────────────────────────────────────────────

interface ScopedLeg extends JournalLeg {
  r: number;
  result: number;
  closedAt: string;
}

interface ClosedTrade {
  trade: JournalTrade;
  legs: ScopedLeg[];
  openedAt: Date;
  closedAt: Date;
  closePrice: number | null;
  closeReason: CloseReason;
  r: number;
  result: number;
  risk: number;
  /** Risk as a percent of the balance it was sized on; null when a balance is unknown. */
  riskPct: number | null;
  currency: string | null;
  planned: number;
}

interface OpenTrade {
  risk: number;
  currency: string | null;
}

export function inScope(leg: Pick<JournalLeg, "isDemo" | "accountId">, scope: JournalScope): boolean {
  return scope === LIVE_SCOPE ? !leg.isDemo : leg.accountId === scope;
}

/** Reward over risk as the levels were set. */
export function plannedRatio(t: Pick<JournalTrade, "entry" | "stopLoss" | "takeProfit">): number {
  const risk = Math.abs(t.entry - t.stopLoss);
  return risk > 0 ? Math.abs(t.takeProfit - t.entry) / risk : 0;
}

/** Every trade's legs in the scope: closed trades newest first, and the ones still open. */
function split(trades: readonly JournalTrade[], scope: JournalScope): { closed: ClosedTrade[]; open: OpenTrade[] } {
  const closed: ClosedTrade[] = [];
  const open: OpenTrade[] = [];
  for (const trade of trades) {
    // An order with no risk recorded can't be measured in R.
    const legs = trade.legs.filter((l) => inScope(l, scope) && l.riskAmount > 0);
    if (legs.length === 0) continue;
    if (legs.some((l) => l.state !== "closed" || l.closedAt === null || l.result === null)) {
      const stillOpen = legs.filter((l) => l.state === "open");
      open.push({ risk: sum(stillOpen, (l) => l.riskAmount), currency: currencyOf(stillOpen) });
      continue;
    }
    const scoped = legs.map((l) => ({ ...l, result: l.result!, closedAt: l.closedAt!, r: l.result! / l.riskAmount }));
    const last = scoped.reduce((a, b) => (Date.parse(b.closedAt) > Date.parse(a.closedAt) ? b : a));
    const balances = scoped.map((l) => l.balanceAtSend);
    const risk = sum(scoped, (l) => l.riskAmount);
    closed.push({
      trade,
      legs: scoped,
      openedAt: new Date(Math.min(...scoped.map((l) => Date.parse(l.openedAt)))),
      closedAt: new Date(Date.parse(last.closedAt)),
      closePrice: last.closePrice,
      closeReason: last.closeReason ?? "other",
      r: mean(scoped, (l) => l.r),
      result: sum(scoped, (l) => l.result),
      risk,
      riskPct: balances.every((b) => b && b > 0) ? (100 * risk) / sum(balances, (b) => b ?? 0) : null,
      currency: currencyOf(scoped),
      planned: plannedRatio(trade),
    });
  }
  closed.sort((a, b) => b.closedAt.getTime() - a.closedAt.getTime());
  return { closed, open };
}

// ─── What the screen shows ───────────────────────────────────────────────────

export interface ChartPoint {
  /** Percent of the width. */
  x: number;
  /** Fraction of the line's area, from its top. */
  y: number;
  tip: { name: string; r: string; run: string; won: boolean };
}

export interface ChartView {
  /** Fractions of the line's area, from its top. */
  ticks: { label: string; at: number; zero: boolean }[];
  /** In a 100 × 100 box. */
  linePath: string;
  areaPath: string;
  points: ChartPoint[];
  /** Fractions of the bars' band, from its top: each trade's R under the line. */
  bars: { won: boolean; from: number; size: number }[];
  barZero: number;
  /** `wide` labels suit the desktop chart, `compact` ones the phone's. */
  dates: { text: string; x: number; atEnd: boolean; wide: boolean; compact: boolean }[];
}

export interface TradeRow {
  id: string;
  symbol: string;
  direction: Direction;
  timeframe: string;
  closedDay: string;
  closedTime: string;
  held: string;
  /** The "Closed by" column. */
  closedBy: string;
  /** "Closed by you", or the reason, after the date on phones. */
  how: string;
  r: string;
  won: boolean;
  money: string;
  risk: string;
  riskPct: string;
  planned: string;
  opened: string;
  levels: { label: string; value: string }[];
  legs: { name: string; risk: string; r: string; money: string; won: boolean }[];
  note: string;
  /** Names the row for assistive technology: "XAUUSD Long, closed 9 Dec". */
  label: string;
}

export interface GroupRow {
  name: string;
  /** "Demo, not in the totals", under a demo account while live accounts are shown. */
  sub: string | null;
  won: string;
  planned: string;
  average: string;
  total: string;
  positive: boolean;
  money: string;
  /** The bar from the zero line, in percent of the bar's track. */
  origin: number;
  size: number;
}

export interface JournalView {
  scopeOptions: { id: JournalScope; label: string }[];
  scopeLabel: string;
  byOptions: { id: JournalGroupBy; label: string }[];
  /** Shown in place of everything else when there's nothing to show. */
  empty: { title: string; text: string; canStart: boolean } | null;
  total: string;
  totalNote: string;
  change: string | null;
  keyRows: { label: string; value: string }[];
  chart: ChartView;
  risk: {
    average: string;
    note: string;
    rows: { name: string; set: string; average: string; pct: string; largest: string }[];
  };
  rr: {
    planned: string;
    actual: string;
    /** Percent of the track. */
    plannedWidth: number;
    actualWidth: number;
    closings: { name: string; n: number; planned: string; average: string; total: string; positive: boolean }[];
  };
  groups: { head: string; rows: GroupRow[]; note: string | null };
  trades: { counts: Record<JournalShow, number>; rows: TradeRow[] };
}

const BY_LABEL: Record<JournalGroupBy, string> = { symbol: "Symbol", direction: "Direction", day: "Day", account: "Account" };
const BY_HEAD: Record<JournalGroupBy, string> = { symbol: "Symbol", direction: "Direction", day: "Day opened", account: "Account" };
const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const CLOSE_ORDER: readonly CloseReason[] = ["take_profit", "stop_loss", "trader", "stop_out", "other"];

export function journalView(data: JournalData, filters: JournalFilters, notes: Readonly<Record<string, string>> = {}): JournalView {
  const f = formattersFor(data.timeZone);
  const now = Date.parse(data.now);
  const scope = filters.scope === LIVE_SCOPE || data.accounts.some((a) => a.id === filters.scope) ? filters.scope : LIVE_SCOPE;
  const live = scope === LIVE_SCOPE;
  const by: JournalGroupBy = filters.by === "account" && !live ? "symbol" : filters.by;
  const short = (d: Date) => f.dayMonth.format(d);
  const nameOf = (t: ClosedTrade) => `${t.trade.symbol} ${DIRECTION_LABEL[t.trade.direction]}, closed ${short(t.closedAt)}`;

  const { closed: mine, open } = split(data.trades, scope);
  const day = 86_400_000;
  const list = mine.filter((t) => t.closedAt.getTime() > now - filters.range * day);
  const before = mine.filter((t) => {
    const at = t.closedAt.getTime();
    return at <= now - filters.range * day && at > now - 2 * filters.range * day;
  });
  const n = list.length;
  const won = list.filter((t) => t.r > 0);
  const lost = list.filter((t) => t.r <= 0);
  const total = sum(list, (t) => t.r);
  const few = n < FEW;
  const currency = currencyOf(list.flatMap((t) => t.legs));

  const scopeOptions = [
    { id: LIVE_SCOPE, label: "Live accounts" },
    ...data.accounts.map((a) => ({ id: a.id, label: a.isDemo ? `${a.label} · Demo` : a.label })),
  ];
  const none = mine.length === 0;

  // Running total, oldest first.
  const oldest = [...list].reverse();
  const runs: number[] = [];
  let run = 0;
  let high = 0;
  let drop = 0;
  for (const t of oldest) {
    run += t.r;
    high = Math.max(high, run);
    drop = Math.min(drop, run - high);
    runs.push(run);
  }

  const planned = mean(list, (t) => t.planned);
  const actual = mean(won, (t) => t.r);
  const widest = Math.max(planned, actual, 0.1);
  const change = !few && before.length >= FEW ? sum(before, (t) => t.r) : null;

  const largest = list.reduce<ClosedTrade | null>((a, t) => (!a || t.risk > a.risk ? t : a), null);
  const openRisk = sum(open, (o) => o.risk);
  const openCurrency = currencyOf(open.filter((o) => o.risk > 0).map((o) => ({ currency: o.currency ?? "" })));
  const openLine = open.length
    ? `${plural(open.length, "trade")} ${open.length === 1 ? "is" : "are"} open now${openCurrency ? `, with ${money(openRisk, openCurrency)} at risk` : ""}.`
    : "Nothing is open now.";

  return {
    scopeOptions,
    scopeLabel: scopeOptions.find((o) => o.id === scope)?.label ?? "Live accounts",
    byOptions: (Object.keys(BY_LABEL) as JournalGroupBy[])
      .filter((id) => id !== "account" || live)
      .map((id) => ({ id, label: BY_LABEL[id] })),
    empty:
      n > 0
        ? null
        : none
          ? { title: "No closed trades yet", text: "When a trade you placed with Trill closes at your broker, it appears here.", canStart: true }
          : { title: `No trades closed in the last ${filters.range} days`, text: "Try a longer period, or another account.", canStart: false },

    total: formatR(total),
    totalNote: currency
      ? `${netMoney(sum(list, (t) => t.result), currency)} after commission and swap, from ${plural(n, "closed trade")}.`
      : `From ${plural(n, "closed trade")}, after commission and swap.`,
    change: change === null ? null : `The ${filters.range} days before made ${formatR(change)}.`,
    keyRows: [
      { label: "Trades won", value: few ? `${won.length} of ${n}` : `${Math.round((100 * won.length) / Math.max(1, n))}%` },
      { label: "Average win", value: won.length ? formatR(actual, 2) : "—" },
      { label: "Average loss", value: lost.length ? formatR(mean(lost, (t) => t.r), 2) : "—" },
      { label: "Average trade", value: formatR(total / Math.max(1, n), 2) },
      { label: "Biggest drop from a high", value: drop ? formatR(drop) : "—" },
    ],
    chart: chartView(oldest, runs, short, nameOf),

    risk: {
      average: currency ? money(mean(list, (t) => t.risk), currency) : "—",
      note: largest
        ? largest.currency
          ? `The most you risked on one trade was ${money(largest.risk, largest.currency)}, on ${largest.trade.symbol} on ${short(largest.openedAt)}. ${openLine}`
          : `Your largest risk on one trade was on ${largest.trade.symbol} on ${short(largest.openedAt)}. ${openLine}`
        : openLine,
      rows: riskRows(list, data.accounts, scope),
    },

    rr: {
      planned: planned.toFixed(1),
      actual: won.length ? actual.toFixed(1) : "—",
      plannedWidth: (100 * planned) / widest,
      actualWidth: won.length ? (100 * actual) / widest : 0,
      closings: CLOSE_ORDER.map((reason) => ({ reason, rows: list.filter((t) => t.closeReason === reason) }))
        .filter((g) => g.rows.length)
        .map((g) => {
          const totalR = sum(g.rows, (t) => t.r);
          return {
            name: CLOSE_REASON_LABEL[g.reason],
            n: g.rows.length,
            planned: mean(g.rows, (t) => t.planned).toFixed(1),
            average: formatR(mean(g.rows, (t) => t.r), 2),
            total: formatR(totalR),
            positive: totalR >= 0,
          };
        }),
    },

    groups: {
      head: BY_HEAD[by],
      rows: groupRows(by, list, data, scope, filters.range, now, f),
      note:
        by === "account" && list.some((t) => t.legs.length > 1)
          ? "A trade taken on several accounts is listed under each of them, so these don’t add up to the total."
          : null,
    },

    trades: {
      counts: { all: n, won: won.length, lost: lost.length },
      rows: list
        .filter((t) => (filters.show === "all" ? true : filters.show === "won" ? t.r > 0 : t.r <= 0))
        .map((t) => tradeRow(t, f, notes)),
    },
  };
}

function chartView(
  oldest: readonly ClosedTrade[],
  runs: readonly number[],
  short: (d: Date) => string,
  nameOf: (t: ClosedTrade) => string,
): ChartView {
  const n = oldest.length;
  const hi = Math.max(1, ...runs);
  const lo = Math.min(0, ...runs);
  const step = [1, 2, 5, 10, 20, 50].find((s) => (hi - lo) / s <= 4) ?? 100;
  const pad = (hi - lo) * 0.06;
  const top = hi + pad;
  const bottom = lo < 0 ? lo - pad : 0;
  const y = (v: number) => (top - v) / (top - bottom);
  const x = (i: number) => ((i + 0.5) / Math.max(1, n)) * 100;

  const ticks: ChartView["ticks"] = [];
  for (let v = Math.ceil(bottom / step) * step; v <= top; v += step) {
    ticks.push({ label: v === 0 ? "0" : `${v > 0 ? "+" : MINUS}${Math.abs(v)}R`, at: y(v), zero: v === 0 });
  }
  const path = runs.map((v, i) => `L${x(i).toFixed(2)} ${(100 * y(v)).toFixed(2)}`).join(" ");
  const base = `M0 ${(100 * y(0)).toFixed(2)}`;

  const best = Math.max(1, ...oldest.map((t) => t.r));
  const worst = Math.max(1, ...oldest.map((t) => -t.r));
  const unit = 1 / (best + worst);
  const barZero = best * unit;

  const every = (k: number) => Math.max(1, Math.round(n / k));
  return {
    ticks,
    linePath: n ? `${base} ${path}` : "",
    areaPath: n ? `${base} ${path} L${x(n - 1).toFixed(2)} ${(100 * y(0)).toFixed(2)} Z` : "",
    points: oldest.map((t, i) => ({
      x: x(i),
      y: y(runs[i]),
      tip: { name: nameOf(t), r: formatR(t.r, 2), run: formatR(runs[i]), won: t.r > 0 },
    })),
    bars: oldest.map((t) => {
      const size = Math.abs(t.r) * unit;
      return { won: t.r > 0, from: t.r > 0 ? barZero - size : barZero, size };
    }),
    barZero,
    dates: oldest
      .map((t, i) => {
        const last = i === n - 1;
        return {
          text: short(t.closedAt),
          x: x(i),
          atEnd: last && n > 10,
          wide: (n - 1 - i) % every(6) === 0 && (last || x(i) > 3),
          compact: (n - 1 - i) % every(4) === 0 && (last || x(i) > 8),
        };
      })
      .filter((d) => d.wide || d.compact),
  };
}

function riskRows(list: readonly ClosedTrade[], accounts: readonly JournalAccount[], scope: JournalScope): JournalView["risk"]["rows"] {
  const byAccount = new Map<string, ScopedLeg[]>();
  for (const leg of list.flatMap((t) => t.legs)) {
    const key = leg.accountId ?? `gone:${leg.accountLabel}`;
    byAccount.set(key, [...(byAccount.get(key) ?? []), leg]);
  }
  const known = accounts.filter((a) => scope === LIVE_SCOPE || a.id === scope).map((a) => a.id);
  const keys = [...known.filter((id) => byAccount.has(id)), ...[...byAccount.keys()].filter((k) => !known.includes(k))];
  return keys.map((key) => {
    const legs = byAccount.get(key)!;
    const account = accounts.find((a) => a.id === key);
    const cur = currencyOf(legs);
    const withBalance = legs.filter((l) => l.balanceAtSend && l.balanceAtSend > 0);
    const show = (v: number) => (cur ? money(v, cur) : "—");
    return {
      name: account?.label ?? legs[0].accountLabel,
      set: account ? `${account.riskPct.toLocaleString("en-US", { maximumFractionDigits: 2 })}%` : "—",
      average: show(mean(legs, (l) => l.riskAmount)),
      pct: withBalance.length ? `${mean(withBalance, (l) => (100 * l.riskAmount) / l.balanceAtSend!).toFixed(2)}%` : "—",
      largest: show(Math.max(...legs.map((l) => l.riskAmount))),
    };
  });
}

function groupRows(
  by: JournalGroupBy,
  list: readonly ClosedTrade[],
  data: JournalData,
  scope: JournalScope,
  range: JournalRange,
  now: number,
  f: Formatters,
): GroupRow[] {
  type Group = { name: string; demo: boolean; rows: ClosedTrade[] };
  let groups: Group[];
  switch (by) {
    case "symbol":
      groups = [...new Set(list.map((t) => t.trade.symbol))].map((s) => ({
        name: s,
        demo: false,
        rows: list.filter((t) => t.trade.symbol === s),
      }));
      break;
    case "direction":
      groups = (["long", "short"] as const).map((d) => ({
        name: DIRECTION_LABEL[d],
        demo: false,
        rows: list.filter((t) => t.trade.direction === d),
      }));
      break;
    case "day":
      groups = WEEK.map((name) => ({ name, demo: false, rows: list.filter((t) => f.weekday.format(t.openedAt) === name) }));
      break;
    case "account": {
      // Each account on its own, demo ones too (marked), each trade at that account's own R.
      const ids = data.accounts.map((a) => a.id);
      groups = data.accounts.map((a) => ({
        name: a.label,
        demo: a.isDemo,
        rows: split(data.trades, a.id).closed.filter((t) => t.closedAt.getTime() > now - range * 86_400_000),
      }));
      const gone = new Set(list.flatMap((t) => t.legs.filter((l) => !l.accountId || !ids.includes(l.accountId)).map((l) => l.accountLabel)));
      for (const label of gone) {
        groups.push({
          name: label,
          demo: false,
          rows: list
            .filter((t) => t.legs.some((l) => !l.accountId && l.accountLabel === label))
            .map((t) => {
              const legs = t.legs.filter((l) => !l.accountId && l.accountLabel === label);
              return { ...t, legs, r: mean(legs, (l) => l.r), result: sum(legs, (l) => l.result), currency: currencyOf(legs) };
            }),
        });
      }
      break;
    }
  }
  const filled = groups.filter((g) => g.rows.length).map((g) => ({ ...g, total: sum(g.rows, (t) => t.r) }));
  if (by === "symbol" || by === "account") filled.sort((a, b) => Number(a.demo) - Number(b.demo) || b.total - a.total);
  const best = Math.max(0, ...filled.map((g) => g.total));
  const worst = Math.max(0, ...filled.map((g) => -g.total));
  const spread = Math.max(0.1, best + worst);
  const origin = (100 * worst) / spread;
  return filled.map((g) => {
    const cur = currencyOf(g.rows.flatMap((t) => t.legs));
    return {
      name: g.name,
      sub: g.demo && scope === LIVE_SCOPE ? "Demo, not in the totals" : null,
      won: `${g.rows.filter((t) => t.r > 0).length} of ${g.rows.length}`,
      planned: mean(g.rows, (t) => t.planned).toFixed(1),
      average: formatR(mean(g.rows, (t) => t.r), 2),
      total: formatR(g.total),
      positive: g.total >= 0,
      money: cur ? netMoney(sum(g.rows, (t) => t.result), cur) : "—",
      origin,
      size: (100 * Math.abs(g.total)) / spread,
    };
  });
}

function tradeRow(t: ClosedTrade, f: Formatters, notes: Readonly<Record<string, string>>): TradeRow {
  const { trade } = t;
  const price = (v: number | null) => (v === null ? "—" : formatPrice(v, trade.priceDigits));
  const side = DIRECTION_LABEL[trade.direction];
  return {
    id: trade.signalId,
    symbol: trade.symbol,
    direction: trade.direction,
    timeframe: trade.timeframe ?? "",
    closedDay: f.dayMonth.format(t.closedAt),
    closedTime: f.time.format(t.closedAt),
    held: formatHeld(t.openedAt, t.closedAt),
    closedBy: CLOSE_REASON_LABEL[t.closeReason],
    how: t.closeReason === "trader" ? "Closed by you" : CLOSE_REASON_LABEL[t.closeReason],
    r: formatR(t.r, 2),
    won: t.r > 0,
    money: t.currency ? netMoney(t.result, t.currency) : "",
    risk: t.currency ? money(t.risk, t.currency) : "—",
    riskPct: t.riskPct === null ? "" : `${t.riskPct.toFixed(2)}%`,
    planned: t.planned.toFixed(1),
    opened: `${f.weekdayShort.format(t.openedAt)} ${f.dayMonth.format(t.openedAt)}, ${f.time.format(t.openedAt)}`,
    levels: [
      { label: "Entry", value: price(trade.entry) },
      { label: "Stop loss", value: price(trade.stopLoss) },
      { label: "Take profit", value: price(trade.takeProfit) },
      { label: "Closed at", value: price(t.closePrice) },
    ],
    legs: t.legs.map((l) => ({
      name: l.accountLabel,
      risk: `${money(l.riskAmount, l.currency || "USD")} risked`,
      r: formatR(l.r, 2),
      money: netMoney(l.result, l.currency || "USD"),
      won: l.r > 0,
    })),
    note: notes[trade.signalId] ?? trade.note,
    label: `${trade.symbol} ${side}, closed ${f.dayMonth.format(t.closedAt)}`,
  };
}
