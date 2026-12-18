import { describe, expect, it } from "vitest";
import { closeReasonOf, endedUnfilled, readPosition, type PositionDeal } from "./trades";

// The deals of a real position on the user's Exness MT5 demo (2026-12-09), as MetaApi returned them.
const OPEN: PositionDeal = {
  type: "DEAL_TYPE_BUY",
  time: "2026-12-09T18:58:09.291Z",
  entryType: "DEAL_ENTRY_IN",
  volume: 0.08,
  price: 3783.417,
  commission: 0,
  swap: 0,
  profit: 0,
  reason: "DEAL_REASON_MOBILE",
};
const CLOSE: PositionDeal = {
  type: "DEAL_TYPE_SELL",
  time: "2026-12-09T19:04:20.932Z",
  entryType: "DEAL_ENTRY_OUT",
  volume: 0.08,
  price: 3749.368,
  commission: 0,
  swap: 0,
  profit: -272.4,
  reason: "DEAL_REASON_MOBILE",
};

describe("readPosition", () => {
  it("is pending with no deals yet", () => {
    expect(readPosition([])).toEqual({ state: "pending" });
  });

  it("is open after the opening deal alone", () => {
    expect(readPosition([OPEN])).toEqual({
      state: "open",
      openedAt: new Date(OPEN.time),
      openPrice: 3783.417,
      volume: 0.08,
      profit: 0,
      commission: 0,
      swap: 0,
    });
  });

  it("reads a closed position: when, where, why and what it made", () => {
    expect(readPosition([CLOSE, OPEN])).toEqual({
      state: "closed",
      openedAt: new Date(OPEN.time),
      openPrice: 3783.417,
      volume: 0.08,
      closedAt: new Date(CLOSE.time),
      closePrice: 3749.368,
      closeReason: "trader",
      profit: -272.4,
      commission: 0,
      swap: 0,
    });
  });

  it("stays open while part of it is still open, and averages partial closes by volume", () => {
    const partial = { ...CLOSE, volume: 0.03, price: 3800, profit: 50, reason: "DEAL_REASON_CLIENT" };
    expect(readPosition([OPEN, partial]).state).toBe("open");

    const rest = { ...CLOSE, time: "2026-12-09T20:00:00.000Z", volume: 0.05, price: 3820, profit: 150, reason: "DEAL_REASON_TP" };
    const reading = readPosition([OPEN, partial, rest]);
    expect(reading).toMatchObject({ state: "closed", closeReason: "take_profit", profit: 200 });
    if (reading.state !== "closed") throw new Error("closed");
    expect(reading.closePrice).toBeCloseTo((3800 * 0.03 + 3820 * 0.05) / 0.08, 6);
    expect(reading.closedAt).toEqual(new Date(rest.time));
  });

  it("adds commission and swap from every deal, opening ones included", () => {
    const reading = readPosition([
      { ...OPEN, commission: -3.5 },
      { ...CLOSE, commission: -3.5, swap: -1.2, profit: 40 },
    ]);
    expect(reading).toMatchObject({ profit: 40, commission: -7, swap: -1.2 });
  });

  it("ignores balance and other non-trading deals", () => {
    expect(readPosition([{ type: "DEAL_TYPE_BALANCE", time: OPEN.time, profit: 1000 }])).toEqual({ state: "pending" });
  });

  it("reads MetaTrader 4 deals with no entry type: the first opened, the rest closed", () => {
    const reading = readPosition([
      { type: "DEAL_TYPE_BUY", time: OPEN.time, volume: 0.1, price: 1.1 },
      { type: "DEAL_TYPE_SELL", time: CLOSE.time, volume: 0.1, price: 1.09, profit: -100, reason: "DEAL_REASON_SL" },
    ]);
    expect(reading).toMatchObject({ state: "closed", closeReason: "stop_loss", openPrice: 1.1, closePrice: 1.09 });
  });
});

describe("closeReasonOf", () => {
  it("maps MetaTrader's reasons", () => {
    expect(closeReasonOf("DEAL_REASON_TP")).toBe("take_profit");
    expect(closeReasonOf("DEAL_REASON_SL")).toBe("stop_loss");
    expect(closeReasonOf("DEAL_REASON_SO")).toBe("stop_out");
    expect(closeReasonOf("DEAL_REASON_MOBILE")).toBe("trader");
    expect(closeReasonOf("DEAL_REASON_EXPERT")).toBe("trader");
    expect(closeReasonOf(undefined)).toBe("other");
  });
});

describe("endedUnfilled", () => {
  it("is true for a cancelled, expired or refused order only", () => {
    // The user's first real order, a sell limit, as MetaApi reported it after it was cancelled.
    expect(endedUnfilled("ORDER_STATE_CANCELED")).toBe(true);
    expect(endedUnfilled("ORDER_STATE_EXPIRED")).toBe(true);
    expect(endedUnfilled("ORDER_STATE_FILLED")).toBe(false);
    expect(endedUnfilled(undefined)).toBe(false);
  });
});
