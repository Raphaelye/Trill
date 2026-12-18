import type { Quote, SymbolSpec } from "@/lib/domain/symbols";

/**
 * MetaApi's trading-API answers (positions, orders, deals, symbol specification and price) and how
 * they become Trill's figures. Pure, so the arithmetic is unit-tested without a broker; the calls
 * themselves are in ./trading.ts. Field names are MetaApi's (metaapi.cloud-sdk models, checked
 * against live answers on 2026-12-08).
 */

export interface MetaSpec {
  symbol: string;
  tickSize: number;
  minVolume: number;
  maxVolume: number;
  volumeStep: number;
  digits: number;
  stopsLevel?: number;
  /** SYMBOL_TRADE_MODE_FULL, _LONGONLY, _SHORTONLY, _CLOSEONLY or _DISABLED. */
  tradeMode?: string;
  /** Per weekday (SUNDAY…SATURDAY), in broker time, "HH:mm:ss.SSS". */
  tradeSessions?: Partial<Record<string, { from: string; to: string }[]>>;
}

export interface MetaPrice {
  symbol: string;
  bid: number;
  ask: number;
  /** Value of one tick on one lot, in the account currency; the loss side is the one risk uses. */
  lossTickValue?: number;
  profitTickValue?: number;
  /** UTC ISO time, and the same moment in broker time ("YYYY-MM-DD HH:mm:ss.SSS"). */
  time: string;
  brokerTime: string;
}

export interface MetaPosition {
  id: string | number;
  type: string;
  symbol: string;
  openPrice: number;
  volume: number;
  profit?: number;
  unrealizedProfit?: number;
  unrealizedSwap?: number;
  unrealizedCommission?: number;
  swap?: number;
  commission?: number;
  clientId?: string;
  comment?: string;
}

export interface MetaOrder {
  id: string | number;
  type: string;
  /** ORDER_STATE_PLACED, _FILLED, _CANCELED, _EXPIRED, _REJECTED… */
  state: string;
  symbol: string;
  openPrice: number;
  clientId?: string;
  comment?: string;
  positionId?: string | number;
}

export interface MetaDeal {
  id: string;
  /** DEAL_TYPE_BUY, DEAL_TYPE_SELL, DEAL_TYPE_BALANCE, DEAL_TYPE_COMMISSION… */
  type: string;
  profit?: number;
  commission?: number;
  swap?: number;
  time: string;
  /** DEAL_ENTRY_IN opens a position; DEAL_ENTRY_OUT (or _OUT_BY, _INOUT) closes some or all of it. */
  entryType?: string;
  volume?: number;
  price?: number;
  /** The order behind the deal, and the position it belongs to (the ticket of the order that opened it). */
  orderId?: string;
  positionId?: string;
  /** DEAL_REASON_TP, _SL, _SO (stop out), _CLIENT, _MOBILE, _WEB, _EXPERT… (seen on Exness MT5, 2026-12-17). */
  reason?: string;
}

/** The broker's spec and current price for one symbol, as Trill sizes orders with them. */
export function toSymbolSpec(symbol: string, spec: MetaSpec, price: MetaPrice): SymbolSpec | null {
  const tickValue = price.lossTickValue ?? price.profitTickValue;
  // No tick value means lots can't be sized in the account currency (PRD §7.1 step 4): don't guess.
  if (!tickValue || tickValue <= 0 || !(spec.tickSize > 0)) return null;
  return {
    symbol,
    digits: spec.digits,
    tickSize: spec.tickSize,
    tickValue,
    volumeMin: spec.minVolume,
    volumeStep: spec.volumeStep,
    volumeMax: spec.maxVolume,
    stopsLevel: spec.stopsLevel ?? 0,
  };
}

export function toQuote(price: MetaPrice): Quote {
  return { bid: price.bid, ask: price.ask };
}

/** Broker time minus UTC, in ms, from one moment given both ways ("2026-12-08 14:12:22.847"). */
export function brokerOffsetMs(time: string, brokerTime: string): number {
  const broker = Date.parse(`${brokerTime.replace(" ", "T")}Z`);
  const utc = Date.parse(time);
  if (!Number.isFinite(broker) || !Number.isFinite(utc)) return 0;
  // Whole minutes: the two strings can differ by a few ms.
  return Math.round((broker - utc) / 60_000) * 60_000;
}

/** Midnight at the broker, the account's day boundary for the daily loss check (PRD §7.2), in UTC. */
export function brokerDayStart(now: Date, offsetMs: number): Date {
  const day = 24 * 60 * 60_000;
  const brokerNow = now.getTime() + offsetMs;
  return new Date(Math.floor(brokerNow / day) * day - offsetMs);
}

const WEEKDAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

function msOfDay(text: string): number {
  const [h = "0", m = "0", rest = "0"] = text.split(":");
  return (Number(h) * 3600 + Number(m) * 60 + Number(rest)) * 1000;
}

/**
 * Whether the symbol can be traded now: a trade mode that opens positions, inside one of today's
 * trade sessions in broker time. A spec without sessions is taken as open; the broker refuses
 * the order itself if it isn't (TRADE_RETCODE_MARKET_CLOSED).
 */
export function tradableNow(spec: MetaSpec, now: Date, offsetMs: number): boolean {
  if (spec.tradeMode === "SYMBOL_TRADE_MODE_DISABLED" || spec.tradeMode === "SYMBOL_TRADE_MODE_CLOSEONLY") return false;
  const sessions = spec.tradeSessions;
  if (!sessions || Object.keys(sessions).length === 0) return true;
  const broker = new Date(now.getTime() + offsetMs);
  const today = sessions[WEEKDAYS[broker.getUTCDay()]] ?? [];
  const at = broker.getUTCHours() * 3_600_000 + broker.getUTCMinutes() * 60_000 + broker.getUTCSeconds() * 1000;
  return today.some((s) => at >= msOfDay(s.from) && at <= msOfDay(s.to));
}

/** Deposits, withdrawals and credit move the balance but aren't trading results. */
const NOT_TRADING = new Set(["DEAL_TYPE_BALANCE", "DEAL_TYPE_CREDIT", "DEAL_TYPE_BONUS", "DEAL_TYPE_CORRECTION"]);

/**
 * Today's loss as a percent of the day's starting balance (PRD §7.2): what closed since the broker's
 * midnight, plus what the open positions show now, counted only when the sum is a loss.
 */
export function dailyLossPct(input: { balance: number; deals: readonly MetaDeal[]; positions: readonly MetaPosition[] }): number {
  const realised = input.deals
    .filter((d) => !NOT_TRADING.has(d.type))
    .reduce((sum, d) => sum + (d.profit ?? 0) + (d.commission ?? 0) + (d.swap ?? 0), 0);
  const floating = input.positions.reduce(
    (sum, p) =>
      sum + (p.unrealizedProfit ?? p.profit ?? 0) + (p.unrealizedSwap ?? p.swap ?? 0) + (p.unrealizedCommission ?? p.commission ?? 0),
    0,
  );
  const startBalance = input.balance - realised;
  const loss = -(realised + floating);
  if (loss <= 0 || startBalance <= 0) return 0;
  return (loss / startBalance) * 100;
}

/** An order, position or deal Trill sent: MetaApi keeps the clientId in the order comment. */
export function carriesClientId(item: { clientId?: string; comment?: string }, clientId: string): boolean {
  return item.clientId === clientId || item.comment === clientId;
}
