/**
 * How an order Trill placed ended at its broker, read from the deals of its MetaTrader position
 * (trade analytics, PRD §6.10). Pure, so the rules are tested without MetaApi; the upkeep loop
 * reads the deals and saves what this makes of them (lib/app-data/tradeRecorder.ts).
 *
 * A position's deals, as MetaApi gives them (seen on Exness MT5, 2026-12-18): one DEAL_ENTRY_IN
 * deal that opened it, then one or more DEAL_ENTRY_OUT deals that closed it, each with its volume,
 * price, profit, commission, swap and the reason it happened.
 */

/** pending: the order hasn't filled yet. unfilled: it ended without filling (cancelled, expired). */
export type TradeState = "pending" | "open" | "closed" | "unfilled";

export type CloseReason = "take_profit" | "stop_loss" | "trader" | "stop_out" | "other";

/** The "Closed by" column. */
export const CLOSE_REASON_LABEL: Record<CloseReason, string> = {
  take_profit: "Take profit",
  stop_loss: "Stop loss",
  trader: "You",
  stop_out: "Stop out",
  other: "Broker",
};

/** The fields of a MetaApi deal this reads. */
export interface PositionDeal {
  type: string;
  entryType?: string;
  volume?: number;
  price?: number;
  profit?: number;
  commission?: number;
  swap?: number;
  /** UTC, ISO 8601. */
  time: string;
  reason?: string;
}

interface Money {
  profit: number;
  commission: number;
  swap: number;
}

export type PositionReading =
  | { state: "pending" }
  | ({ state: "open"; openedAt: Date; openPrice: number | null; volume: number | null } & Money)
  | ({
      state: "closed";
      openedAt: Date;
      openPrice: number | null;
      volume: number | null;
      closedAt: Date;
      closePrice: number | null;
      closeReason: CloseReason;
    } & Money);

const TRADING = new Set(["DEAL_TYPE_BUY", "DEAL_TYPE_SELL"]);
const CLOSING = new Set(["DEAL_ENTRY_OUT", "DEAL_ENTRY_OUT_BY", "DEAL_ENTRY_INOUT"]);
/** A position counts as closed once this little volume or less is left open (volumes are in 0.01 lots). */
const VOLUME_EPSILON = 1e-6;

/** Who or what closed the position, from MetaTrader's reason on the deal that closed it. */
export function closeReasonOf(reason: string | undefined): CloseReason {
  switch (reason) {
    case "DEAL_REASON_TP":
      return "take_profit";
    case "DEAL_REASON_SL":
      return "stop_loss";
    case "DEAL_REASON_SO":
      return "stop_out";
    // By hand in a terminal or app, or by an expert advisor the trader runs: Trill never closes positions.
    case "DEAL_REASON_CLIENT":
    case "DEAL_REASON_MOBILE":
    case "DEAL_REASON_WEB":
    case "DEAL_REASON_EXPERT":
      return "trader";
    default:
      return "other";
  }
}

/** Volume-weighted, or the plain average when volumes are missing; null with no prices at all. */
function averagePrice(deals: readonly PositionDeal[]): number | null {
  const priced = deals.filter((d) => typeof d.price === "number" && d.price > 0);
  if (priced.length === 0) return null;
  // One deal is the usual case: its own price, without the float noise of a weighted average.
  if (priced.length === 1) return priced[0].price ?? null;
  const weight = priced.reduce((sum, d) => sum + (d.volume ?? 0), 0);
  if (weight <= 0) return priced.reduce((sum, d) => sum + (d.price ?? 0), 0) / priced.length;
  return priced.reduce((sum, d) => sum + (d.price ?? 0) * (d.volume ?? 0), 0) / weight;
}

const volumeOf = (deals: readonly PositionDeal[]) => deals.reduce((sum, d) => sum + (d.volume ?? 0), 0);
const time = (d: PositionDeal) => Date.parse(d.time);

/** What a position's deals say about it. Deals of other positions must not be passed in. */
export function readPosition(deals: readonly PositionDeal[]): PositionReading {
  const trading = deals.filter((d) => TRADING.has(d.type) && Number.isFinite(time(d))).sort((a, b) => time(a) - time(b));
  // Without an entry type (MetaTrader 4), the first deal opened the position and the rest closed it.
  const opens = trading.filter((d, i) => (d.entryType ? d.entryType === "DEAL_ENTRY_IN" : i === 0));
  const closes = trading.filter((d, i) => (d.entryType ? CLOSING.has(d.entryType) : i > 0));
  if (opens.length === 0) return { state: "pending" };

  // Commission and swap sit on opening and closing deals alike, so every deal of the position counts.
  const money: Money = {
    profit: deals.reduce((sum, d) => sum + (d.profit ?? 0), 0),
    commission: deals.reduce((sum, d) => sum + (d.commission ?? 0), 0),
    swap: deals.reduce((sum, d) => sum + (d.swap ?? 0), 0),
  };
  const opened = {
    openedAt: new Date(time(opens[0])),
    openPrice: averagePrice(opens),
    volume: volumeOf(opens) || null,
  };

  const openVolume = volumeOf(opens);
  const closed = closes.length > 0 && (openVolume <= 0 || volumeOf(closes) >= openVolume - VOLUME_EPSILON);
  if (!closed) return { state: "open", ...opened, ...money };

  const last = closes[closes.length - 1];
  return {
    state: "closed",
    ...opened,
    closedAt: new Date(time(last)),
    closePrice: averagePrice(closes),
    closeReason: closeReasonOf(last.reason),
    ...money,
  };
}

/** A pending order that ended at the broker without filling: cancelled, expired or refused. */
export function endedUnfilled(orderState: string | undefined): boolean {
  return orderState === "ORDER_STATE_CANCELED" || orderState === "ORDER_STATE_EXPIRED" || orderState === "ORDER_STATE_REJECTED";
}
