import type { Direction } from "@/lib/domain/direction";
import type { ExecutionStatus } from "@/lib/domain/executions";
import {
  dayGroupLabel,
  formatDay,
  formatMoney,
  formatPrice,
  formatRatio,
  formatRowTime,
  formatTime,
  formatWhen,
} from "@/lib/format";
import { signalHref } from "@/lib/routes";
import { needsAttention, outcomeSummary, riskReward, signalNote, totalRisk } from "./derive";
import type { SignalView } from "./types";

/**
 * A signal as one row of a list, with every figure already formatted on the server, so the
 * dashboard (server) and History (client filters) draw the same row and the client never formats
 * dates in a different time zone from the server.
 */
export interface SignalRow {
  id: string;
  href: string;
  symbol: string;
  timeframe: string | null;
  direction: Direction;
  imageUrl: string | null;
  entry: string;
  stopLoss: string;
  takeProfit: string;
  riskReward: string;
  risk: string;
  /** "Today, 13:05" */
  when: string;
  /** The same moment split for two-line cells: "Today" over "13:05". */
  day: string;
  time: string;
  /** History day group: "Today", "Yesterday", "Monday", "Earlier". */
  dayGroup: string;
  /** History time column: "13:05", or "21 Nov" for older rows. */
  rowTime: string;
  results: { account: string; accountId: string; status: ExecutionStatus }[];
  summary: string;
  attention: boolean;
  note: { text: string; problem: boolean } | null;
}

export function toSignalRow(view: SignalView, now: Date): SignalRow {
  const { signal, priceDigits } = view;
  const createdAt = new Date(signal.createdAt);
  const risk = totalRisk(view.executions);
  const currency = view.executions[0]?.currency ?? "USD";
  return {
    id: signal.id,
    href: signalHref(signal.id),
    symbol: signal.symbol,
    timeframe: view.timeframe,
    direction: signal.direction,
    imageUrl: view.imageUrl,
    entry: formatPrice(signal.levels.entry, priceDigits),
    stopLoss: formatPrice(signal.levels.stopLoss, priceDigits),
    takeProfit: formatPrice(signal.levels.takeProfit, priceDigits),
    riskReward: formatRatio(riskReward(signal.levels)),
    risk: risk > 0 ? formatMoney(risk, currency, 0) : "—",
    when: formatWhen(createdAt, now),
    day: formatDay(createdAt, now),
    time: formatTime(createdAt),
    dayGroup: dayGroupLabel(createdAt, now),
    rowTime: formatRowTime(createdAt, now),
    results: view.executions.map((e) => ({ account: e.accountLabel, accountId: e.accountId, status: e.status })),
    summary: outcomeSummary(view.executions),
    attention: needsAttention(view),
    note: signalNote(view),
  };
}
