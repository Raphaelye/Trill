import { describe, expect, it } from "vitest";
import {
  checkAccountEdit,
  dailyLossAdvice,
  minRiskRewardAdvice,
  openTradesAdvice,
  readNumber,
  riskAdvice,
  type AdviceContext,
} from "./accountSettings";

const edit = (input: unknown) => checkAccountEdit(input);
const value = (input: unknown) => {
  const result = edit(input);
  if (!result.ok) throw new Error(result.message);
  return result.edit;
};

describe("readNumber", () => {
  it("reads what traders type, with a comma or a dot", () => {
    expect(readNumber("1.5")).toBe(1.5);
    expect(readNumber(" 1,5 ")).toBe(1.5);
    expect(readNumber(".5")).toBe(0.5);
    expect(readNumber(2)).toBe(2);
  });

  it("refuses signs, exponents, separators and blanks", () => {
    for (const text of ["-1", "+1", "1e3", "1,000.5", "", " ", "abc", "1.2.3"]) expect(readNumber(text)).toBeNull();
    expect(readNumber(Number.NaN)).toBeNull();
    expect(readNumber(-1)).toBeNull();
    expect(readNumber(null)).toBeNull();
  });
});

describe("checkAccountEdit", () => {
  it("tidies a new name and keeps it within the limit", () => {
    expect(value({ field: "label", value: "  FTMO   Challenge " })).toEqual({ field: "label", value: "FTMO Challenge" });
    expect(edit({ field: "label", value: "   " })).toMatchObject({ ok: false });
    expect(edit({ field: "label", value: "x".repeat(41) })).toMatchObject({ ok: false });
  });

  it("switches an account on and off only with a real boolean", () => {
    expect(value({ field: "enabled", value: false })).toEqual({ field: "enabled", value: false });
    expect(edit({ field: "enabled", value: "false" })).toMatchObject({ ok: false });
  });

  it("leaves risk per trade to the trader, refusing only none at all or more than the balance", () => {
    expect(value({ field: "riskPct", value: "0.25" })).toEqual({ field: "riskPct", value: 0.25 });
    expect(value({ field: "riskPct", value: "50" })).toEqual({ field: "riskPct", value: 50 });
    expect(value({ field: "riskPct", value: "100" })).toEqual({ field: "riskPct", value: 100 });
    expect(edit({ field: "riskPct", value: "150" })).toEqual({ ok: false, message: "That's more than the whole balance: enter 100 or less." });
    expect(edit({ field: "riskPct", value: "0" })).toEqual({ ok: false, message: "Enter a percent above 0." });
    expect(edit({ field: "riskPct", value: "0.125" })).toEqual({ ok: false, message: "Use two decimal places at most." });
  });

  it("checks the daily loss limit against its own unit", () => {
    expect(value({ field: "maxDailyLoss", unit: "percent", value: "3" })).toEqual({ field: "maxDailyLoss", unit: "percent", value: 3 });
    expect(value({ field: "maxDailyLoss", unit: "amount", value: "500" })).toEqual({ field: "maxDailyLoss", unit: "amount", value: 500 });
    expect(value({ field: "maxDailyLoss", unit: "amount", value: "2500000" })).toMatchObject({ value: 2_500_000 });
    expect(edit({ field: "maxDailyLoss", unit: "percent", value: "500" })).toMatchObject({ ok: false });
    expect(edit({ field: "maxDailyLoss", unit: "pips", value: "5" })).toMatchObject({ ok: false });
  });

  it("wants a whole number of open trades", () => {
    expect(value({ field: "maxOpenTrades", value: "8" })).toEqual({ field: "maxOpenTrades", value: 8 });
    expect(value({ field: "maxOpenTrades", value: "40" })).toEqual({ field: "maxOpenTrades", value: 40 });
    expect(edit({ field: "maxOpenTrades", value: "2.5" })).toEqual({ ok: false, message: "Enter a whole number." });
    expect(edit({ field: "maxOpenTrades", value: "0" })).toMatchObject({ ok: false });
  });

  it("accepts a minimum R:R of 0, meaning any", () => {
    expect(value({ field: "minRiskReward", value: "0" })).toEqual({ field: "minRiskReward", value: 0 });
    expect(value({ field: "minRiskReward", value: "1.25" })).toEqual({ field: "minRiskReward", value: 1.25 });
  });

  it("takes no lot cap as null, or a cap in lots", () => {
    expect(value({ field: "maxLot", value: null })).toEqual({ field: "maxLot", value: null });
    expect(value({ field: "maxLot", value: "2.5" })).toEqual({ field: "maxLot", value: 2.5 });
    expect(value({ field: "maxLot", value: "500" })).toEqual({ field: "maxLot", value: 500 });
    expect(edit({ field: "maxLot", value: "0" })).toMatchObject({ ok: false });
  });

  it("cleans the allowed symbols: upper case, no repeats, sorted", () => {
    expect(value({ field: "allowedSymbols", value: ["eurusd", " XAUUSD", "EURUSD"] })).toEqual({
      field: "allowedSymbols",
      value: ["EURUSD", "XAUUSD"],
    });
    expect(value({ field: "allowedSymbols", value: [] })).toEqual({ field: "allowedSymbols", value: [] });
    expect(edit({ field: "allowedSymbols", value: ["XAU USD"] })).toMatchObject({ ok: false });
    expect(edit({ field: "allowedSymbols", value: "XAUUSD" })).toMatchObject({ ok: false });
  });

  it("keeps the broker's spelling in a symbol map but cleans Trill's side", () => {
    expect(value({ field: "symbolMap", value: { xauusd: " XAUUSDm ", "EURUSD": "EURUSD.r" } })).toEqual({
      field: "symbolMap",
      value: { EURUSD: "EURUSD.r", XAUUSD: "XAUUSDm" },
    });
    expect(edit({ field: "symbolMap", value: { XAUUSD: "XAU USD" } })).toMatchObject({ ok: false });
    expect(edit({ field: "symbolMap", value: { XAUUSD: "" } })).toMatchObject({ ok: false });
    expect(edit({ field: "symbolMap", value: { xauusd: "A", XAUUSD: "B" } })).toEqual({ ok: false, message: "XAUUSD is mapped twice." });
    expect(edit({ field: "symbolMap", value: ["XAUUSD"] })).toMatchObject({ ok: false });
  });

  it("refuses fields that aren't settings, like the MetaApi ID or the owner", () => {
    expect(edit({ field: "metaapiAccountId", value: "x" })).toMatchObject({ ok: false });
    expect(edit({ field: "userId", value: "user_x" })).toMatchObject({ ok: false });
    expect(edit(null)).toMatchObject({ ok: false });
    expect(edit("riskPct")).toMatchObject({ ok: false });
  });
});

describe("recommendations", () => {
  const context: AdviceContext = { riskPct: 1, maxDailyLoss: { unit: "percent", value: 3 }, balance: 10_000 };

  it("says nothing inside the recommendations", () => {
    expect(riskAdvice(1, context)).toBeNull();
    expect(riskAdvice(2, context)).toBeNull();
    expect(dailyLossAdvice({ unit: "percent", value: 5 }, context)).toBeNull();
    expect(openTradesAdvice(10, context)).toBeNull();
    expect(minRiskRewardAdvice(1)).toBeNull();
  });

  it("puts a high risk per trade in what a losing streak costs", () => {
    expect(riskAdvice(10, context)).toBe(
      "Above the recommended 2%: five losing trades in a row would cost about 41% of the balance. " +
        "One losing trade would reach the daily loss limit (3%) and stop new trades for the day.",
    );
    expect(riskAdvice(2.5, { ...context, maxDailyLoss: { unit: "percent", value: 5 } })).toBe(
      "Above the recommended 2%: five losing trades in a row would cost about 12% of the balance.",
    );
  });

  it("weighs a daily loss amount against the balance, and only once the balance is known", () => {
    expect(dailyLossAdvice({ unit: "amount", value: 800 }, context)).toBe("That's 8% of the balance, above the recommended 5%.");
    expect(dailyLossAdvice({ unit: "amount", value: 800 }, { ...context, balance: null })).toBeNull();
    expect(dailyLossAdvice({ unit: "percent", value: 0.5 }, context)).toBe(
      "At or below the risk per trade (1%): one losing trade would stop new trades for the day.",
    );
  });

  it("adds up what many open trades could lose together", () => {
    expect(openTradesAdvice(25, context)).toBe(
      "Above the recommended 10. If 25 trades at 1% risk all hit their stop loss, the account would lose about 25%.",
    );
    expect(openTradesAdvice(200, context)).toMatch(/could lose its whole balance/);
  });

  it("explains a minimum R:R under 1", () => {
    expect(minRiskRewardAdvice(0.5)).toMatch(/win makes less than a loss costs/);
    expect(minRiskRewardAdvice(0)).toMatch(/^0 accepts every setup/);
  });
});
