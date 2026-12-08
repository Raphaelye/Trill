import type { TradingAccount } from "./accounts";
import type { Direction } from "./direction";
import type { OrderType } from "./executions";
import type { PriceLevels } from "./signals";
import type { SkipReasonCode } from "./skipReasons";
import { brokerSymbolFor, type Quote, type SymbolSpec } from "./symbols";

/**
 * The risk engine (PRD §7, §8): lot size per account and whether the account can take the
 * signal. The confirmation screen runs it for the preview; the execution worker must run the same
 * code again at run time, on the server, because the client is never trusted for lot size.
 */

/** Money lost on one lot if the stop is hit, in the account currency. */
export function lossPerLot(stop: number, spec: SymbolSpec): number {
  return (stop / spec.tickSize) * spec.tickValue;
}

function stepDecimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

/** Round a volume down to the broker's step (never up, which would exceed the user's risk). */
export function floorToStep(volume: number, step: number): number {
  const steps = Math.floor(volume / step + 1e-9);
  return Number((steps * step).toFixed(stepDecimals(step)));
}

/** Lots for a risk amount: risk ÷ (stop in ticks × tick value), rounded down to the lot step. */
export function sizePosition(riskAmount: number, stop: number, spec: SymbolSpec): number {
  const perLot = lossPerLot(stop, spec);
  return perLot > 0 ? floorToStep(riskAmount / perLot, spec.volumeStep) : 0;
}

export interface PreviewInput {
  account: TradingAccount;
  /** Live balance, or the last known one while the account is starting. */
  balance: number | null;
  openTrades: number;
  /** Today's realised plus floating loss, in percent of balance. */
  dailyLossPct: number;
  symbol: string;
  /** Null until the levels are complete and fit the direction. */
  levels: PriceLevels | null;
  /** Null when no market data exists for the symbol. */
  spec: SymbolSpec | null;
}

export type AccountPreview =
  | {
      kind: "ready";
      brokerSymbol: string;
      lots: number;
      riskAmount: number;
      /** Set when the max-lot cap lowered the size (LOT_ABOVE_MAX is a warning, not a skip). */
      cappedAt: number | null;
    }
  /** Idle or connecting: started for this signal and offered once it is online. */
  | { kind: "starting"; brokerSymbol: string | null }
  /** The account could trade the symbol, but the levels aren't valid yet. */
  | { kind: "needs_levels"; brokerSymbol: string }
  | { kind: "skip"; code: SkipReasonCode; values?: Record<string, string | number> };

function skip(code: SkipReasonCode, values?: Record<string, string | number>): AccountPreview {
  return { kind: "skip", code, values };
}

/** One account's preview for a signal, checked in the order of PRD §8. */
export function previewAccount(input: PreviewInput): AccountPreview {
  const { account, symbol, levels, spec } = input;
  const risk = account.risk;

  if (!account.enabled) return skip("ACCOUNT_DISABLED");
  if (account.status === "auth_failed") return skip("AUTH_FAILED");
  if (account.status === "offline") return skip("ACCOUNT_OFFLINE");

  // The symbol map, else the broker's own list (read while the account was last online).
  const brokerSymbol = brokerSymbolFor(symbol, risk.symbolMap, account.brokerSymbols);
  const startingUp = account.status === "idle" || account.status === "connecting";
  // An account starting up whose list Trill hasn't read yet may well have it: it's read on connect.
  const listUnknown = !account.brokerSymbols?.length;
  if (!brokerSymbol && !(startingUp && listUnknown)) return skip("SYMBOL_NOT_FOUND", { symbol });
  if (risk.allowedSymbols.length > 0 && !risk.allowedSymbols.includes(symbol)) {
    return skip("SYMBOL_NOT_ALLOWED");
  }
  if (input.openTrades >= risk.maxOpenTrades) {
    return skip("MAX_OPEN_TRADES", { open: input.openTrades, max: risk.maxOpenTrades });
  }
  if (startingUp) return { kind: "starting", brokerSymbol };
  if (!brokerSymbol) return skip("SYMBOL_NOT_FOUND", { symbol });
  // Online, and the broker has no specification for it: the name exists only in the map.
  if (!spec) return skip("SYMBOL_NOT_FOUND", { symbol });
  if (!levels) return { kind: "needs_levels", brokerSymbol };

  const stop = Math.abs(levels.entry - levels.stopLoss);
  const target = Math.abs(levels.takeProfit - levels.entry);
  const rr = stop > 0 ? target / stop : 0;
  if (rr < risk.minRiskReward) {
    return skip("RR_BELOW_MIN", { rr: rr.toFixed(1), min: risk.minRiskReward.toFixed(1) });
  }
  if (spec.stopsLevel > 0 && Math.min(stop, target) / spec.tickSize < spec.stopsLevel) {
    return skip("SL_TOO_CLOSE");
  }

  const balance = input.balance;
  if (balance == null || balance <= 0) return skip("ACCOUNT_OFFLINE");

  let lots = sizePosition((balance * risk.riskPct) / 100, stop, spec);
  let cappedAt: number | null = null;
  const cap = Math.min(risk.maxLot ?? Infinity, spec.volumeMax);
  if (lots > cap) {
    lots = floorToStep(cap, spec.volumeStep);
    cappedAt = lots;
  }
  if (lots < spec.volumeMin) return skip("LOT_BELOW_MIN", { min: spec.volumeMin.toFixed(2) });

  const riskAmount = lots * lossPerLot(stop, spec);

  // §7.2: skip when this trade's loss at SL would push today's loss past the limit.
  const limit = risk.maxDailyLoss;
  const lossToday = (input.dailyLossPct / 100) * balance;
  const limitAmount = limit.unit === "percent" ? (limit.value / 100) * balance : limit.value;
  if (lossToday + riskAmount > limitAmount) return skip("DAILY_LOSS_LIMIT");

  // INSUFFICIENT_MARGIN needs the broker's margin for the sized order: the worker asks for it just
  // before placing (lib/execution/process.ts). MARKET_CLOSED comes from brokerSkip below.

  return { kind: "ready", brokerSymbol, lots, riskAmount, cappedAt };
}

/** What the broker says about the account right now, as far as the skip reasons go (PRD §8). */
export interface BrokerGate {
  connected: boolean;
  investor: boolean;
  tradeAllowed: boolean;
}

/**
 * The checks only a live answer from the broker can make, in PRD §8's order. The confirmation
 * screen runs them on its live reading, the worker again just before it sends. Null means go on.
 */
export function brokerSkip(state: BrokerGate | null, market: { tradable: boolean } | null): SkipReasonCode | null {
  if (!state || !state.connected) return "ACCOUNT_OFFLINE";
  if (state.investor) return "INVESTOR_PASSWORD";
  if (!state.tradeAllowed) return "TRADING_NOT_ALLOWED";
  if (market && !market.tradable) return "MARKET_CLOSED";
  return null;
}

const DEFAULT_DRIFT_FRACTION = 0.0002;

/**
 * How far from Entry, in points, a market order may still go: the account's own tolerance for the
 * symbol if the trader set one (PRD §6.3), else about 0.02% of the price (2 pips on EURUSD, 75
 * cents on gold at 3,800), until the symbol classes are defined.
 */
export function driftPointsFor(tolerance: Readonly<Record<string, number>>, symbol: string, quote: Quote, tickSize: number): number {
  const own = tolerance[symbol];
  if (own != null && own > 0) return own;
  const mid = (quote.bid + quote.ask) / 2;
  return Math.max(1, Math.round((mid * DEFAULT_DRIFT_FRACTION) / tickSize));
}

/**
 * Which order goes to the broker (PRD §6.9). Far from the price the pending type follows from
 * Entry against the quote; within the drift tolerance the trader picks Market or that pending
 * order on the confirmation screen.
 */
export interface OrderPlan {
  pending: OrderType;
  /** The side of the quote the order is measured against: ask for Long, bid for Short. */
  price: number;
  distance: number;
  /** Entry is above that price. */
  above: boolean;
  /** Within the drift tolerance, so the trader chooses Market or the pending order. */
  near: boolean;
}

export function planOrder(direction: Direction, entry: number, quote: Quote, tolerance: number): OrderPlan {
  const price = direction === "long" ? quote.ask : quote.bid;
  const above = entry > price;
  const pending: OrderType =
    direction === "long" ? (above ? "buy_stop" : "buy_limit") : above ? "sell_limit" : "sell_stop";
  const distance = Math.abs(entry - price);
  return { pending, price, distance, above, near: distance <= tolerance };
}
