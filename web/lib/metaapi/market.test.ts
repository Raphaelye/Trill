import { describe, expect, it } from "vitest";
import {
  brokerDayStart,
  brokerOffsetMs,
  carriesClientId,
  dailyLossPct,
  toSymbolSpec,
  tradableNow,
  type MetaPrice,
  type MetaSpec,
} from "./market";

/** Exness MT5 trial's gold, as MetaApi answered on 2026-12-08 (trimmed). */
const GOLD_SPEC: MetaSpec = {
  symbol: "XAUUSDm",
  tickSize: 0.001,
  minVolume: 0.01,
  maxVolume: 200,
  volumeStep: 0.01,
  digits: 3,
  stopsLevel: 0,
  tradeMode: "SYMBOL_TRADE_MODE_FULL",
  tradeSessions: {
    SUNDAY: [{ from: "23:01:00.000", to: "23:59:59.999" }],
    MONDAY: [
      { from: "00:00:00.000", to: "21:57:59.999" },
      { from: "23:00:00.000", to: "23:59:59.999" },
    ],
    FRIDAY: [{ from: "00:00:00.000", to: "21:57:59.999" }],
  },
};

const GOLD_PRICE: MetaPrice = {
  symbol: "XAUUSDm",
  bid: 3778.751,
  ask: 3778.951,
  profitTickValue: 0.1,
  lossTickValue: 0.1,
  time: "2026-12-08T12:12:22.847Z",
  brokerTime: "2026-12-08 12:12:22.847",
};

describe("toSymbolSpec", () => {
  it("sizes with the broker's loss-side tick value, in the account currency", () => {
    expect(toSymbolSpec("XAUUSD", GOLD_SPEC, GOLD_PRICE)).toEqual({
      symbol: "XAUUSD",
      digits: 3,
      tickSize: 0.001,
      tickValue: 0.1,
      volumeMin: 0.01,
      volumeStep: 0.01,
      volumeMax: 200,
      stopsLevel: 0,
    });
  });

  it("refuses to size without a tick value rather than guess one", () => {
    expect(toSymbolSpec("XAUUSD", GOLD_SPEC, { ...GOLD_PRICE, lossTickValue: undefined, profitTickValue: undefined })).toBeNull();
    expect(toSymbolSpec("XAUUSD", GOLD_SPEC, { ...GOLD_PRICE, lossTickValue: 0 })).toBeNull();
  });
});

describe("broker time", () => {
  it("reads the broker's offset from UTC", () => {
    expect(brokerOffsetMs(GOLD_PRICE.time, GOLD_PRICE.brokerTime)).toBe(0);
    expect(brokerOffsetMs("2026-12-08T12:12:22.847Z", "2026-12-08 14:12:22.851")).toBe(2 * 3_600_000);
  });

  it("starts the trading day at the broker's midnight", () => {
    const now = new Date("2026-12-08T23:30:00Z");
    expect(brokerDayStart(now, 0).toISOString()).toBe("2026-12-08T00:00:00.000Z");
    // UTC+2: already the 9th at the broker, whose midnight was 22:00 UTC.
    expect(brokerDayStart(now, 2 * 3_600_000).toISOString()).toBe("2026-12-08T22:00:00.000Z");
  });
});

describe("tradableNow", () => {
  it("is open inside a trade session and closed in the daily break", () => {
    expect(tradableNow(GOLD_SPEC, new Date("2026-12-07T12:00:00Z"), 0)).toBe(true); // Monday
    expect(tradableNow(GOLD_SPEC, new Date("2026-12-07T22:30:00Z"), 0)).toBe(false); // Monday break
    expect(tradableNow(GOLD_SPEC, new Date("2026-12-07T23:30:00Z"), 0)).toBe(true);
  });

  it("is closed at the weekend and on days without sessions", () => {
    expect(tradableNow(GOLD_SPEC, new Date("2026-12-05T12:00:00Z"), 0)).toBe(false); // Saturday
    expect(tradableNow(GOLD_SPEC, new Date("2026-12-08T12:00:00Z"), 0)).toBe(false); // Tuesday isn't listed here
  });

  it("follows the broker's clock, not UTC", () => {
    // A UTC+2 broker: 21:30 UTC on Friday is 23:30 there, after Friday's session ends.
    expect(tradableNow(GOLD_SPEC, new Date("2026-12-04T21:30:00Z"), 2 * 3_600_000)).toBe(false); // Friday 23:30 broker
    expect(tradableNow(GOLD_SPEC, new Date("2026-12-04T19:30:00Z"), 2 * 3_600_000)).toBe(true); // Friday 21:30 broker
  });

  it("is closed when the broker allows closing only, and open without session data", () => {
    expect(tradableNow({ ...GOLD_SPEC, tradeMode: "SYMBOL_TRADE_MODE_CLOSEONLY" }, new Date("2026-12-07T12:00:00Z"), 0)).toBe(false);
    expect(tradableNow({ ...GOLD_SPEC, tradeSessions: undefined }, new Date("2026-12-05T12:00:00Z"), 0)).toBe(true);
  });
});

describe("dailyLossPct (PRD §7.2)", () => {
  it("counts closed losses and floating ones against the day's starting balance", () => {
    // Started at 10,000; lost 200 closed (balance now 9,800) and 100 floating: 3% of 10,000.
    const pct = dailyLossPct({
      balance: 9_800,
      deals: [{ id: "1", type: "DEAL_TYPE_SELL", profit: -190, commission: -7, swap: -3, time: "2026-12-08T09:00:00Z" }],
      positions: [{ id: 9, type: "POSITION_TYPE_BUY", symbol: "XAUUSDm", openPrice: 1, volume: 1, unrealizedProfit: -100 }],
    });
    expect(pct).toBeCloseTo(3, 9);
  });

  it("leaves deposits out, and is 0 on a winning day", () => {
    expect(
      dailyLossPct({
        balance: 2_000,
        deals: [{ id: "1", type: "DEAL_TYPE_BALANCE", profit: 1_000, time: "2026-12-08T09:00:00Z" }],
        positions: [],
      }),
    ).toBe(0);
    expect(
      dailyLossPct({
        balance: 1_050,
        deals: [{ id: "2", type: "DEAL_TYPE_BUY", profit: 50, time: "2026-12-08T09:00:00Z" }],
        positions: [{ id: 3, type: "POSITION_TYPE_SELL", symbol: "EURUSDm", openPrice: 1, volume: 1, unrealizedProfit: -20 }],
      }),
    ).toBe(0);
  });
});

describe("carriesClientId", () => {
  it("finds Trill's orders by clientId, or by the comment MetaApi keeps it in", () => {
    expect(carriesClientId({ clientId: "TR_a_b" }, "TR_a_b")).toBe(true);
    expect(carriesClientId({ comment: "TR_a_b" }, "TR_a_b")).toBe(true);
    expect(carriesClientId({ clientId: "TR_a_c", comment: "manual" }, "TR_a_b")).toBe(false);
  });
});
