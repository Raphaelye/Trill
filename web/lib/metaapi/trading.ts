import "server-only";
import { fail, request, tradingApi, TRILL_MAGIC, type RawResponse } from "./api";
import type { MetaDeal, MetaOrder, MetaPosition, MetaPrice, MetaSpec } from "./market";

/**
 * MetaApi's trading API over plain REST: an account's figures, symbols, prices and orders, and
 * placing an order. Every read is free (MetaApi bills deployed hours, not calls) and needs the
 * account deployed: an undeployed one answers 404, and asking repeatedly turns that into 429.
 * Docs: https://metaapi.cloud/docs/client/restApi/overview/
 */

/** Where an account's trading API lives. */
export interface TradingTarget {
  metaapiAccountId: string;
  region: string;
}

/** Reads; placing an order has its own, longer limit below. */
const READ_TIMEOUT_MS = 12_000;
/** Longer than the worker waits (lib/execution/process.ts), which then looks the order up. */
const TRADE_TIMEOUT_MS = 30_000;

async function call(target: TradingTarget, path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<RawResponse> {
  const base = await tradingApi(target.region);
  return request(`${base}/users/current/accounts/${encodeURIComponent(target.metaapiAccountId)}${path}`, {
    timeoutMs: READ_TIMEOUT_MS,
    ...init,
  });
}

async function read<T>(target: TradingTarget, path: string): Promise<T> {
  const result = await call(target, path);
  if (result.status !== 200) fail(result);
  return result.body as T;
}

/** A read where 404 means "no such thing" rather than "account not deployed". */
async function readOrNull<T>(target: TradingTarget, path: string): Promise<T | null> {
  const result = await call(target, path);
  if (result.status === 404) return null;
  if (result.status !== 200) fail(result);
  return result.body as T;
}

const list = <T>(body: unknown): T[] => (Array.isArray(body) ? (body as T[]) : []);

export interface AccountInformation {
  broker: string;
  currency: string;
  balance: number;
  equity: number;
  freeMargin: number;
  isDemo: boolean;
  /** False when the broker or the account doesn't allow trading. */
  tradeAllowed: boolean;
  /** Connected with the investor (read-only) password (g2 accounts report this). */
  investor: boolean;
}

/** The account's figures from its MetaTrader terminal; null until the terminal is ready. */
export async function readAccountInformation(target: TradingTarget): Promise<AccountInformation | null> {
  const body = await readOrNull<{
    broker?: string;
    currency?: string;
    balance?: number;
    equity?: number;
    freeMargin?: number;
    type?: string;
    tradeAllowed?: boolean;
    investorMode?: boolean;
  }>(target, "/account-information");
  if (!body || typeof body.currency !== "string" || typeof body.balance !== "number") return null;
  return {
    broker: body.broker ?? "",
    currency: body.currency,
    balance: body.balance,
    equity: body.equity ?? body.balance,
    freeMargin: body.freeMargin ?? body.balance,
    isDemo: body.type === "ACCOUNT_TRADE_MODE_DEMO",
    tradeAllowed: body.tradeAllowed !== false,
    investor: body.investorMode === true,
  };
}

export async function readPositions(target: TradingTarget): Promise<MetaPosition[]> {
  return list<MetaPosition>(await read(target, "/positions"));
}

/** Pending orders. */
export async function readOrders(target: TradingTarget): Promise<MetaOrder[]> {
  return list<MetaOrder>(await read(target, "/orders"));
}

export async function readHistoryOrders(target: TradingTarget, from: Date, to: Date): Promise<MetaOrder[]> {
  return list<MetaOrder>(await read(target, `/history-orders/time/${from.toISOString()}/${to.toISOString()}`));
}

export async function readDeals(target: TradingTarget, from: Date, to: Date): Promise<MetaDeal[]> {
  return list<MetaDeal>(await read(target, `/history-deals/time/${from.toISOString()}/${to.toISOString()}`));
}

/**
 * Every deal of one position, opening and closing ones together, oldest first. In MetaTrader 5 a
 * position's ID is the ticket of the order that opened it (seen on Exness, 2026-12-18).
 */
export async function readPositionDeals(target: TradingTarget, positionId: string): Promise<MetaDeal[]> {
  return list<MetaDeal>(await read(target, `/history-deals/position/${encodeURIComponent(positionId)}`));
}

/** An order that is no longer pending (filled, cancelled, expired…), by its ticket; null while it is still pending. */
export async function readHistoryOrder(target: TradingTarget, ticket: string): Promise<MetaOrder | null> {
  return list<MetaOrder>(await read(target, `/history-orders/ticket/${encodeURIComponent(ticket)}`))[0] ?? null;
}

export async function readPosition(target: TradingTarget, id: string): Promise<MetaPosition | null> {
  return readOrNull<MetaPosition>(target, `/positions/${encodeURIComponent(id)}`);
}

/** Now, in UTC and in broker time. */
export async function readServerTime(target: TradingTarget): Promise<{ time: string; brokerTime: string }> {
  return read(target, "/server-time");
}

/** Every symbol name the broker offers this account. */
export async function readSymbols(target: TradingTarget): Promise<string[]> {
  return list<unknown>(await read(target, "/symbols")).filter((s): s is string => typeof s === "string");
}

/** Null when the broker has no such symbol. */
export async function readSpecification(target: TradingTarget, brokerSymbol: string): Promise<MetaSpec | null> {
  return readOrNull<MetaSpec>(target, `/symbols/${encodeURIComponent(brokerSymbol)}/specification`);
}

export async function readPrice(target: TradingTarget, brokerSymbol: string): Promise<MetaPrice | null> {
  return readOrNull<MetaPrice>(target, `/symbols/${encodeURIComponent(brokerSymbol)}/current-price`);
}

/**
 * Margin the order needs, in the account currency. Null when MetaApi can't work it out (it answers
 * 500 for some symbols, leaves `margin` out, or answers 0, as it did for 0.01 lot of Exness gold on
 * 2026-12-08): the broker then checks it itself.
 */
export async function calculateMargin(
  target: TradingTarget,
  order: { symbol: string; type: "ORDER_TYPE_BUY" | "ORDER_TYPE_SELL"; volume: number; openPrice: number },
): Promise<number | null> {
  const result = await call(target, "/calculate-margin", { method: "POST", body: order });
  if (result.status === 200) {
    const margin = (result.body as { margin?: unknown } | null)?.margin;
    return typeof margin === "number" && margin > 0 ? margin : null;
  }
  if (result.status >= 500) return null;
  fail(result);
}

export interface TradeRequest {
  actionType: string;
  symbol: string;
  volume: number;
  openPrice?: number;
  stopLoss: number;
  takeProfit: number;
  clientId: string;
}

/** Sends one order. The raw answer goes to classifyTrade (./trade.ts); a network failure throws. */
export async function sendTrade(target: TradingTarget, trade: TradeRequest): Promise<RawResponse> {
  return call(target, "/trade", { method: "POST", body: { ...trade, magic: TRILL_MAGIC }, timeoutMs: TRADE_TIMEOUT_MS });
}
