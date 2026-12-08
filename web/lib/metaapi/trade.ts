import type { Direction } from "@/lib/domain/direction";
import type { OrderType } from "@/lib/domain/executions";

/**
 * Sending an order through MetaApi's trade endpoint, as plain data (PRD §6.9, §9.3): what goes
 * out, and what each answer means for the worker. Pure, so every code's handling is tested.
 *
 * MetaApi answers a trade the broker refused with HTTP 200 and the MetaTrader code in the body
 * (docs: /client/restApi/api/trade/, /client/models/metatraderTradeResponse/). Success is 0, 10008,
 * 10009, 10010 and 10025. HTTP errors mean MetaApi itself refused or lost the request.
 */

export function actionType(direction: Direction, type: OrderType): string {
  switch (type) {
    case "market":
      return direction === "long" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL";
    case "buy_limit":
      return "ORDER_TYPE_BUY_LIMIT";
    case "buy_stop":
      return "ORDER_TYPE_BUY_STOP";
    case "sell_limit":
      return "ORDER_TYPE_SELL_LIMIT";
    case "sell_stop":
      return "ORDER_TYPE_SELL_STOP";
  }
}

export type TradeOutcome =
  /** The broker took it. */
  | { kind: "ok"; orderId: string | null; positionId: string | null }
  /** The broker refused it: nothing exists. See PlaceResult in lib/execution/broker.ts. */
  | { kind: "rejected"; code: string; message: string; retry: "requote" | "busy" | "no"; retryable: boolean }
  /** It never reached the broker, so certainly nothing was placed. */
  | { kind: "unavailable"; message: string }
  /** It may have reached the broker: look it up by clientId before anything else. */
  | { kind: "unknown"; message: string };

const SUCCESS = new Set(["ERR_NO_ERROR", "TRADE_RETCODE_PLACED", "TRADE_RETCODE_DONE", "TRADE_RETCODE_DONE_PARTIAL", "TRADE_RETCODE_NO_CHANGES"]);
const SUCCESS_NUMERIC = new Set([0, 10008, 10009, 10010, 10025]);

/** Tried again at a fresh price (PRD §9.3: requote, off quotes, price changed). MT5 and MT4 names. */
const REQUOTE = new Set([
  "TRADE_RETCODE_REQUOTE",
  "TRADE_RETCODE_PRICE_CHANGED",
  "TRADE_RETCODE_PRICE_OFF",
  "ERR_NO_QUOTES",
  "ERR_REQUOTE",
  "ERR_OFF_QUOTES",
  "ERR_PRICE_CHANGED",
]);
/** Tried again after a short wait (trade context or server busy). */
const BUSY = new Set([
  "TRADE_RETCODE_TOO_MANY_REQUESTS",
  "TRADE_RETCODE_LOCKED",
  "ERR_SERVER_BUSY",
  "ERR_BROKER_BUSY",
  "ERR_TRADE_CONTEXT_BUSY",
  "ERR_TOO_MANY_REQUESTS",
]);
/** Refused before reaching the broker: nothing was placed. */
const NOT_SENT = new Set([
  "TRADE_RETCODE_DISCONNECTED_BEFORE_TRADE",
  "ERR_NOT_SYNCHRONIZED",
  "TRADE_RETCODE_CONNECTION",
  "ERR_NO_CONNECTION",
]);
/** May or may not have been placed (PRD §9.3: never retry blindly). */
const UNKNOWN = new Set([
  "TRADE_RETCODE_DISCONNECTED_DURING_TRADE",
  "ERR_TRADE_TIMED_OUT",
  "TRADE_RETCODE_TIMEOUT",
  "TRADE_RETCODE_UNKNOWN",
  "ERR_TRADE_TIMEOUT",
]);
/**
 * Failures a manual Retry can't fix (PRD §9.3: invalid stops or volume aren't retried); the trader
 * changes the signal or the account instead.
 */
const FINAL = new Set([
  "TRADE_RETCODE_INVALID",
  "TRADE_RETCODE_INVALID_VOLUME",
  "TRADE_RETCODE_INVALID_PRICE",
  "TRADE_RETCODE_INVALID_STOPS",
  "TRADE_RETCODE_INVALID_EXPIRATION",
  "TRADE_RETCODE_INVALID_FILL",
  "TRADE_RETCODE_INVALID_ORDER",
  "TRADE_RETCODE_TRADE_DISABLED",
  "TRADE_RETCODE_ORDER_TYPE_NOT_SUPPORTED",
  "TRADE_RETCODE_LIMIT_ORDERS",
  "TRADE_RETCODE_LIMIT_VOLUME",
  "TRADE_RETCODE_LIMIT_POSITIONS",
  "TRADE_RETCODE_LONG_ONLY",
  "TRADE_RETCODE_SHORT_ONLY",
  "TRADE_RETCODE_CLOSE_ONLY",
  "TRADE_RETCODE_ONLY_REAL",
  "ERR_MARKET_UNKNOWN_SYMBOL",
  "ERR_INVESTOR",
  "ERR_INVALID_STOPS",
  "ERR_INVALID_TRADE_VOLUME",
  "ERR_INVALID_PRICE",
  "ERR_TRADE_DISABLED",
]);

/** The broker's refusal in the trader's words (PRD §9.3). Codes not listed keep MetaApi's message. */
const PLAIN: Record<string, string> = {
  TRADE_RETCODE_REQUOTE: "The broker requoted the price.",
  TRADE_RETCODE_PRICE_CHANGED: "The price moved before the broker could fill it.",
  TRADE_RETCODE_PRICE_OFF: "The broker had no price for this symbol at that moment.",
  TRADE_RETCODE_TOO_MANY_REQUESTS: "The broker was busy.",
  TRADE_RETCODE_LOCKED: "The broker was busy.",
  TRADE_RETCODE_INVALID_VOLUME: "The broker didn't accept this lot size.",
  TRADE_RETCODE_INVALID_PRICE: "The broker didn't accept the Entry price.",
  TRADE_RETCODE_INVALID_STOPS: "The broker didn't accept the stop loss or take profit. They may be too close to the price.",
  TRADE_RETCODE_TRADE_DISABLED: "Trading is disabled for this symbol on this account.",
  TRADE_RETCODE_MARKET_CLOSED: "The market is closed for this symbol.",
  TRADE_RETCODE_NO_MONEY: "Not enough free margin for this order.",
  TRADE_RETCODE_REJECT: "The broker rejected the order.",
  TRADE_RETCODE_LIMIT_ORDERS: "The account has reached its broker's limit on pending orders.",
  TRADE_RETCODE_LIMIT_VOLUME: "The account has reached its broker's volume limit for this symbol.",
  TRADE_RETCODE_LIMIT_POSITIONS: "The account has reached its broker's limit on open positions.",
  TRADE_RETCODE_LONG_ONLY: "The broker allows only Long positions on this symbol.",
  TRADE_RETCODE_SHORT_ONLY: "The broker allows only Short positions on this symbol.",
  TRADE_RETCODE_CLOSE_ONLY: "The broker allows only closing positions on this symbol.",
  ERR_INVESTOR: "This account is connected with an investor (read-only) password.",
  ERR_MARKET_UNKNOWN_SYMBOL: "The broker doesn't know this symbol. Check the account's symbol map.",
  ERR_NOT_ENOUGH_MONEY: "Not enough free margin for this order.",
  ERR_MARKET_CLOSED: "The market is closed for this symbol.",
};

function text(value: unknown): string | null {
  if (typeof value === "string" && value) return value;
  if (typeof value === "number") return String(value);
  return null;
}

/** What one answer from POST …/trade means: `status` is the HTTP status, `body` its JSON. */
export function classifyTrade(status: number, body: unknown): TradeOutcome {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const apiMessage = text(b.message) ?? `MetaApi answered ${status}.`;

  if (status !== 200) {
    // 404: the account isn't deployed; 401/403: Trill's token; 429: rate limit. None reached the broker.
    if (status === 400) {
      return { kind: "rejected", code: text(b.error) ?? "INVALID_REQUEST", message: apiMessage, retry: "no", retryable: false };
    }
    if (status === 401 || status === 403 || status === 404 || status === 429) return { kind: "unavailable", message: apiMessage };
    // 5xx, a gateway timeout, anything else: the request may have gone through.
    return { kind: "unknown", message: apiMessage };
  }

  const code = text(b.stringCode) ?? text(b.description);
  const numeric = typeof b.numericCode === "number" ? b.numericCode : null;
  if ((code && SUCCESS.has(code)) || (!code && numeric !== null && SUCCESS_NUMERIC.has(numeric))) {
    return { kind: "ok", orderId: text(b.orderId), positionId: text(b.positionId) };
  }
  if (!code) return { kind: "unknown", message: apiMessage };
  if (NOT_SENT.has(code)) return { kind: "unavailable", message: apiMessage };
  if (UNKNOWN.has(code)) return { kind: "unknown", message: apiMessage };

  const message = PLAIN[code] ?? apiMessage;
  if (REQUOTE.has(code)) return { kind: "rejected", code, message, retry: "requote", retryable: true };
  if (BUSY.has(code)) return { kind: "rejected", code, message, retry: "busy", retryable: true };
  return { kind: "rejected", code, message, retry: "no", retryable: !FINAL.has(code) };
}
