import type { ParseState } from "@/lib/app-data/types";
import { DIRECTION_LABEL, type Direction } from "@/lib/domain/direction";
import { parsePrice } from "@/lib/domain/levels";
import type { LevelField, ParseResult } from "@/lib/domain/signals";

/**
 * The chart reader's question and answer (PRD §6.5): what the vision model is told, the strict
 * JSON it must return, and how that answer becomes the confirmation screen's ParseState.
 * Pure, so it is unit-tested; the OpenAI call itself lives in read.ts.
 */

/** Prices come back as the text printed on the chart, so no digit is lost to a float or a rounding. */
export interface ChartAnswer {
  position_box_found: boolean;
  symbol_as_printed: string | null;
  symbol: string | null;
  timeframe: string | null;
  entry: string | null;
  stop_loss: string | null;
  take_profit: string | null;
  confidence: { symbol: number; entry: number; stop_loss: number; take_profit: number };
  notes: string | null;
}

/**
 * Up to this many symbols go into the schema as an enum. Structured Outputs caps enums (500 values
 * in a schema, shorter strings past 250), and one real broker already offers 300+; past it the
 * model writes the ticker in standard form and checkAnswer matches it to the list instead.
 */
export const SYMBOL_ENUM_MAX = 200;

const listed = (symbols: readonly string[]) => symbols.length > 0 && symbols.length <= SYMBOL_ENUM_MAX;

export function readerInstructions(direction: Direction, symbols: readonly string[]): string {
  const word = DIRECTION_LABEL[direction];
  const symbolRule =
    listed(symbols)
      ? "Pick the matching value from the allowed symbols. Broker suffixes, exchange prefixes and separators don't make a different symbol (XAU/USD, OANDA:XAUUSD and XAUUSD.r are XAUUSD), but a different ticker does (XAUUSDT is not XAUUSD). Return null if none matches."
      : "Write it in its standard form without separators, prefixes or suffixes (XAUUSD).";
  return [
    `You read trading chart screenshots for Trill. A trader drew a ${word} position on this chart with a position tool, and orders will be placed from your answer, so copying the numbers exactly matters more than anything else.`,
    "",
    "Find the position box. It has a loss zone (usually red) and a profit zone (usually green, teal or grey) that meet at the entry line. Each of its three lines has a price label on the price axis:",
    "- entry: the label of the line where the two zones meet",
    "- stop_loss: the label at the outer edge of the loss zone",
    "- take_profit: the label at the outer edge of the profit zone",
    "",
    `Copy each price exactly as printed on its label, digit for digit, with its decimals. Never calculate, round, estimate or correct a value, even if the numbers don't seem to fit a ${word}: the trader checks that separately. If a label is missing, cut off or unreadable, return null for it with confidence 0. Ignore every other price label, such as the current price, countdown timers and alerts.`,
    "",
    `symbol: the ticker of the main chart, not of faded or partly hidden items in a list. ${symbolRule}`,
    "",
    "confidence: from 0 to 1, how sure you are that each value is copied exactly.",
    "",
    "If there is no position box, set position_box_found to false and return null for the prices.",
  ].join("\n");
}

const nullableString = (description: string) => ({ type: ["string", "null"], description });

/** The strict JSON schema for Structured Outputs: every field required, nullable as a type union. */
export function answerSchema(symbols: readonly string[]) {
  const confidence = { type: "number", description: "0 to 1. 0 when the value is null." };
  return {
    type: "object",
    properties: {
      position_box_found: {
        type: "boolean",
        description: "True if the image shows a long or short position tool: a box split into a profit zone and a loss zone.",
      },
      symbol_as_printed: nullableString("The main chart's ticker exactly as shown, or null."),
      symbol:
        listed(symbols)
          ? { type: ["string", "null"], enum: [...symbols, null], description: "The matching allowed symbol, or null." }
          : nullableString("The ticker in standard form, or null."),
      timeframe: nullableString("The chart timeframe as shown, for example 2H, 15m or 1D, or null."),
      entry: nullableString("The entry price exactly as printed on its label, or null."),
      stop_loss: nullableString("The stop loss price exactly as printed on its label, or null."),
      take_profit: nullableString("The take profit price exactly as printed on its label, or null."),
      confidence: {
        type: "object",
        properties: { symbol: confidence, entry: confidence, stop_loss: confidence, take_profit: confidence },
        required: ["symbol", "entry", "stop_loss", "take_profit"],
        additionalProperties: false,
      },
      notes: nullableString("What made the chart hard to read, in one short sentence, or null."),
    },
    required: [
      "position_box_found",
      "symbol_as_printed",
      "symbol",
      "timeframe",
      "entry",
      "stop_loss",
      "take_profit",
      "confidence",
      "notes",
    ],
    additionalProperties: false,
  };
}

/** "OANDA:XAU/USD.r" → "XAUUSD": no exchange prefix, broker suffix or separators. Never fuzzier. */
export function normalizeTicker(text: string): string {
  const withoutPrefix = text.trim().toUpperCase().split(":").pop() ?? "";
  return withoutPrefix.split(".")[0].replace(/[^A-Z0-9]/g, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isNullableString = (value: unknown): value is string | null => value === null || typeof value === "string";

function cleanText(value: string | null): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0;
}

export type AnswerCheck = { ok: true; parse: ParseState } | { ok: false; problem: string };

/**
 * Turn the model's JSON into the screen's ParseState. A wrong shape is "malformed" (the caller
 * retries once); a price that doesn't parse is treated as unreadable, not malformed, so the
 * trader enters it by hand (PRD §9.1).
 */
export function checkAnswer(raw: unknown, symbols: readonly string[]): AnswerCheck {
  if (!isRecord(raw)) return { ok: false, problem: "not an object" };
  const { confidence } = raw;
  if (typeof raw.position_box_found !== "boolean") return { ok: false, problem: "position_box_found" };
  for (const key of ["symbol_as_printed", "symbol", "timeframe", "entry", "stop_loss", "take_profit", "notes"]) {
    if (!isNullableString(raw[key])) return { ok: false, problem: key };
  }
  if (!isRecord(confidence)) return { ok: false, problem: "confidence" };
  for (const key of ["symbol", "entry", "stop_loss", "take_profit"]) {
    if (typeof confidence[key] !== "number") return { ok: false, problem: `confidence.${key}` };
  }
  const answer = raw as unknown as ChartAnswer;

  if (!answer.position_box_found) return { ok: true, parse: { status: "no_box" } };

  const tickers = [answer.symbol, answer.symbol_as_printed]
    .filter((t): t is string => t != null)
    .map(normalizeTicker);
  const symbol =
    symbols.length > 0 ? (tickers.find((t) => symbols.includes(t)) ?? null) : (tickers.find(Boolean) ?? null);

  const prices = {
    entry: answer.entry == null ? null : parsePrice(answer.entry),
    stopLoss: answer.stop_loss == null ? null : parsePrice(answer.stop_loss),
    takeProfit: answer.take_profit == null ? null : parsePrice(answer.take_profit),
  };
  const sure: Record<LevelField, number> = {
    symbol: symbol == null ? 0 : clamp01(answer.confidence.symbol),
    entry: prices.entry == null ? 0 : clamp01(answer.confidence.entry),
    stopLoss: prices.stopLoss == null ? 0 : clamp01(answer.confidence.stop_loss),
    takeProfit: prices.takeProfit == null ? 0 : clamp01(answer.confidence.take_profit),
  };

  const result: ParseResult = {
    symbol,
    ...prices,
    confidence: sure,
    timeframe: cleanText(answer.timeframe),
    notes: cleanText(answer.notes),
  };
  return { ok: true, parse: { status: "read", result } };
}
