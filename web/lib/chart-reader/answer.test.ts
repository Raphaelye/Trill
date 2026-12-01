import { describe, expect, it } from "vitest";
import { answerSchema, checkAnswer, normalizeTicker, readerInstructions, type ChartAnswer } from "./answer";

const SYMBOLS = ["EURUSD", "XAUUSD"];

function answer(overrides: Partial<ChartAnswer> = {}): ChartAnswer {
  return {
    position_box_found: true,
    symbol_as_printed: "XAUUSD",
    symbol: "XAUUSD",
    timeframe: "2H",
    entry: "3,928.58",
    stop_loss: "3,947.56",
    take_profit: "3,785.22",
    confidence: { symbol: 0.99, entry: 0.98, stop_loss: 0.97, take_profit: 0.6 },
    notes: null,
    ...overrides,
  };
}

describe("checkAnswer", () => {
  it("turns printed prices into numbers and keeps the reader's confidence", () => {
    expect(checkAnswer(answer(), SYMBOLS)).toEqual({
      ok: true,
      parse: {
        status: "read",
        result: {
          symbol: "XAUUSD",
          entry: 3928.58,
          stopLoss: 3947.56,
          takeProfit: 3785.22,
          confidence: { symbol: 0.99, entry: 0.98, stopLoss: 0.97, takeProfit: 0.6 },
          timeframe: "2H",
          notes: null,
        },
      },
    });
  });

  it("reports no position box", () => {
    expect(checkAnswer(answer({ position_box_found: false }), SYMBOLS)).toEqual({ ok: true, parse: { status: "no_box" } });
  });

  it("treats a price that doesn't parse as unreadable, with confidence 0", () => {
    const checked = checkAnswer(answer({ stop_loss: "3,9?7.56" }), SYMBOLS);
    expect(checked.ok && checked.parse.status === "read" && checked.parse.result).toMatchObject({
      stopLoss: null,
      confidence: { stopLoss: 0 },
    });
  });

  it("keeps a missing label as null", () => {
    const checked = checkAnswer(answer({ stop_loss: null, confidence: { ...answer().confidence, stop_loss: 0.4 } }), SYMBOLS);
    expect(checked.ok && checked.parse.status === "read" && checked.parse.result).toMatchObject({
      stopLoss: null,
      confidence: { stopLoss: 0 },
    });
  });

  it("maps the printed ticker onto a tradable symbol when the pick is missing", () => {
    const checked = checkAnswer(answer({ symbol: null, symbol_as_printed: "OANDA:XAU/USD" }), SYMBOLS);
    expect(checked.ok && checked.parse.status === "read" && checked.parse.result.symbol).toBe("XAUUSD");
  });

  it("never matches a different ticker that merely starts the same", () => {
    const checked = checkAnswer(answer({ symbol: null, symbol_as_printed: "XAUUSDT" }), SYMBOLS);
    expect(checked.ok && checked.parse.status === "read" && checked.parse.result).toMatchObject({
      symbol: null,
      confidence: { symbol: 0 },
    });
  });

  it("drops a symbol the trader's accounts don't trade", () => {
    const checked = checkAnswer(answer({ symbol: "BTCUSD", symbol_as_printed: "BTCUSD" }), SYMBOLS);
    expect(checked.ok && checked.parse.status === "read" && checked.parse.result.symbol).toBeNull();
  });

  it("uses the normalised ticker when there are no accounts to pick from", () => {
    const checked = checkAnswer(answer({ symbol: "xau/usd" }), []);
    expect(checked.ok && checked.parse.status === "read" && checked.parse.result.symbol).toBe("XAUUSD");
  });

  it("clamps confidence to 0–1", () => {
    const checked = checkAnswer(answer({ confidence: { symbol: 7, entry: -1, stop_loss: 0.5, take_profit: 0.5 } }), SYMBOLS);
    expect(checked.ok && checked.parse.status === "read" && checked.parse.result.confidence).toMatchObject({
      symbol: 1,
      entry: 0,
    });
  });

  it("calls a wrong shape malformed, so the reader retries", () => {
    expect(checkAnswer("not json", SYMBOLS)).toEqual({ ok: false, problem: "not an object" });
    expect(checkAnswer({ ...answer(), entry: 3928.58 }, SYMBOLS)).toEqual({ ok: false, problem: "entry" });
    expect(checkAnswer({ ...answer(), confidence: { symbol: 1 } }, SYMBOLS)).toMatchObject({ ok: false });
    expect(checkAnswer({ ...answer(), position_box_found: "yes" }, SYMBOLS)).toMatchObject({ ok: false });
  });
});

describe("normalizeTicker", () => {
  it("drops prefixes, suffixes and separators, nothing else", () => {
    expect(normalizeTicker("OANDA:XAUUSD")).toBe("XAUUSD");
    expect(normalizeTicker("XAUUSD.r")).toBe("XAUUSD");
    expect(normalizeTicker("xau/usd")).toBe("XAUUSD");
    expect(normalizeTicker("US 100")).toBe("US100");
    expect(normalizeTicker("XAUUSDT")).toBe("XAUUSDT");
  });
});

describe("answerSchema", () => {
  it("is strict: every property required, no extra properties", () => {
    const schema = answerSchema(SYMBOLS);
    expect(schema.required).toEqual(Object.keys(schema.properties));
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.confidence.additionalProperties).toBe(false);
  });

  it("limits the symbol to the tradable ones, or null", () => {
    expect(answerSchema(SYMBOLS).properties.symbol).toMatchObject({ enum: ["EURUSD", "XAUUSD", null] });
    expect(answerSchema([]).properties.symbol).not.toHaveProperty("enum");
  });
});

describe("readerInstructions", () => {
  it("names the direction and forbids correcting the digits", () => {
    const text = readerInstructions("long", SYMBOLS);
    expect(text).toContain("drew a Long position");
    expect(text).toContain("Never calculate, round, estimate or correct a value");
    expect(text).toContain("XAUUSDT is not XAUUSD");
  });
});
