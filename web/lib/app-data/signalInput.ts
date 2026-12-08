import { DIRECTIONS, type Direction } from "@/lib/domain/direction";
import type { PriceLevels, ReadLevels } from "@/lib/domain/signals";

/**
 * What Execute sends from the browser (PRD §6.8). A server action is a public endpoint, so every
 * field is checked here before anything else looks at it. Nothing in it is trusted for money:
 * the server works out order types, lots and risk again from the levels and the saved accounts.
 */
export interface ExecuteInput {
  /** Made in the browser when the trader confirms; the same confirmation sent twice is one signal. */
  idempotencyKey: string;
  direction: Direction;
  symbol: string;
  levels: PriceLevels;
  /** Near the price the trader picks Market or the pending order (PRD §6.9). */
  orderChoice: "market" | "pending";
  accountIds: string[];
  timeframe: string | null;
  /** What the chart reader read, to mark edits; the trader's own data, so it only affects their screens. */
  read: ReadLevels | null;
  /** The reader's JSON as returned (PRD §15 correction rate). Dropped when oversized. */
  rawParse: unknown;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SYMBOL = /^[A-Z0-9._-]{1,20}$/;
const MAX_ACCOUNTS = 50;
const MAX_RAW_PARSE_CHARS = 20_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function price(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function maybePrice(value: unknown): number | null | undefined {
  if (value === null) return null;
  return price(value) ?? undefined;
}

function readLevels(value: unknown): ReadLevels | null | undefined {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) return undefined;
  const symbol = value.symbol === null ? null : typeof value.symbol === "string" ? value.symbol.slice(0, 20) : undefined;
  const entry = maybePrice(value.entry);
  const stopLoss = maybePrice(value.stopLoss);
  const takeProfit = maybePrice(value.takeProfit);
  if (symbol === undefined || entry === undefined || stopLoss === undefined || takeProfit === undefined) return undefined;
  return { symbol, entry, stopLoss, takeProfit };
}

function rawParseOf(value: unknown): unknown {
  if (value === undefined) return null;
  try {
    const text = JSON.stringify(value);
    return text !== undefined && text.length <= MAX_RAW_PARSE_CHARS ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** The input, checked and tidied; null when anything is missing or malformed. */
export function parseExecuteInput(raw: unknown): ExecuteInput | null {
  if (!isRecord(raw)) return null;

  const { idempotencyKey, direction, orderChoice, timeframe } = raw;
  if (typeof idempotencyKey !== "string" || !UUID.test(idempotencyKey)) return null;
  if (typeof direction !== "string" || !(DIRECTIONS as readonly string[]).includes(direction)) return null;
  if (orderChoice !== "market" && orderChoice !== "pending") return null;

  const symbol = typeof raw.symbol === "string" ? raw.symbol.trim().toUpperCase() : "";
  if (!SYMBOL.test(symbol)) return null;

  if (!isRecord(raw.levels)) return null;
  const entry = price(raw.levels.entry);
  const stopLoss = price(raw.levels.stopLoss);
  const takeProfit = price(raw.levels.takeProfit);
  if (entry === null || stopLoss === null || takeProfit === null) return null;

  if (!Array.isArray(raw.accountIds) || raw.accountIds.length === 0 || raw.accountIds.length > MAX_ACCOUNTS) return null;
  if (!raw.accountIds.every((id): id is string => typeof id === "string" && UUID.test(id))) return null;
  const accountIds = [...new Set(raw.accountIds.map((id) => id.toLowerCase()))];

  if (timeframe !== null && timeframe !== undefined && (typeof timeframe !== "string" || timeframe.length > 12)) {
    return null;
  }
  const read = readLevels(raw.read);
  if (read === undefined) return null;

  return {
    idempotencyKey: idempotencyKey.toLowerCase(),
    direction: direction as Direction,
    symbol,
    levels: { entry, stopLoss, takeProfit },
    orderChoice,
    accountIds,
    timeframe: typeof timeframe === "string" && timeframe.trim() ? timeframe.trim() : null,
    read,
    rawParse: rawParseOf(raw.rawParse),
  };
}
