import { describe, expect, it } from "vitest";
import { actionType, classifyTrade } from "./trade";

/** What each answer from MetaApi's trade endpoint means for the worker (PRD §9.3). */

const rejected = (stringCode: string, numericCode: number, message = "From the broker") =>
  classifyTrade(200, { numericCode, stringCode, message });

describe("actionType", () => {
  it("sends a market order as a buy or sell by direction, a pending one by its type", () => {
    expect(actionType("long", "market")).toBe("ORDER_TYPE_BUY");
    expect(actionType("short", "market")).toBe("ORDER_TYPE_SELL");
    expect(actionType("short", "sell_limit")).toBe("ORDER_TYPE_SELL_LIMIT");
    expect(actionType("long", "buy_stop")).toBe("ORDER_TYPE_BUY_STOP");
  });
});

describe("classifyTrade", () => {
  it("accepts every success code, with the order and position numbers", () => {
    expect(classifyTrade(200, { numericCode: 10009, stringCode: "TRADE_RETCODE_DONE", orderId: "47137555" })).toEqual({
      kind: "ok",
      orderId: "47137555",
      positionId: null,
    });
    expect(classifyTrade(200, { numericCode: 10008, stringCode: "TRADE_RETCODE_PLACED", orderId: "1", positionId: 2 })).toEqual({
      kind: "ok",
      orderId: "1",
      positionId: "2",
    });
    expect(classifyTrade(200, { numericCode: 0, stringCode: "ERR_NO_ERROR", orderId: "3" }).kind).toBe("ok");
    expect(classifyTrade(200, { numericCode: 10010, orderId: "4" }).kind).toBe("ok");
  });

  it("tries requotes again at a fresh price, and a busy broker after a wait", () => {
    expect(rejected("TRADE_RETCODE_REQUOTE", 10004)).toMatchObject({ kind: "rejected", retry: "requote", retryable: true });
    expect(rejected("TRADE_RETCODE_PRICE_OFF", 10021)).toMatchObject({ retry: "requote" });
    expect(rejected("TRADE_RETCODE_PRICE_CHANGED", 10020)).toMatchObject({ retry: "requote" });
    expect(rejected("TRADE_RETCODE_TOO_MANY_REQUESTS", 10024)).toMatchObject({ retry: "busy", retryable: true });
  });

  it("doesn't offer Retry for invalid stops or volume, and says why in plain words", () => {
    expect(rejected("TRADE_RETCODE_INVALID_STOPS", 10016)).toEqual({
      kind: "rejected",
      code: "TRADE_RETCODE_INVALID_STOPS",
      message: "The broker didn't accept the stop loss or take profit. They may be too close to the price.",
      retry: "no",
      retryable: false,
    });
    expect(rejected("TRADE_RETCODE_INVALID_VOLUME", 10014)).toMatchObject({ retryable: false });
    expect(rejected("ERR_INVESTOR", -8)).toMatchObject({ retryable: false });
  });

  it("offers Retry for refusals that may clear, keeping the broker's message when there's no better one", () => {
    expect(rejected("TRADE_RETCODE_NO_MONEY", 10019)).toMatchObject({ retry: "no", retryable: true, message: "Not enough free margin for this order." });
    expect(rejected("TRADE_RETCODE_MARKET_CLOSED", 10018)).toMatchObject({ retryable: true });
    expect(rejected("TRADE_RETCODE_FROZEN", 10029, "Order is frozen")).toMatchObject({ retryable: true, message: "Order is frozen" });
  });

  it("knows what never reached the broker", () => {
    expect(rejected("TRADE_RETCODE_DISCONNECTED_BEFORE_TRADE", -10).kind).toBe("unavailable");
    expect(rejected("ERR_NOT_SYNCHRONIZED", -5).kind).toBe("unavailable");
    expect(rejected("TRADE_RETCODE_CONNECTION", 10031).kind).toBe("unavailable");
    for (const status of [401, 403, 404, 429]) expect(classifyTrade(status, { error: "x", message: "y" }).kind).toBe("unavailable");
  });

  it("never treats an answer that may hide an order as a refusal", () => {
    expect(rejected("TRADE_RETCODE_DISCONNECTED_DURING_TRADE", -11).kind).toBe("unknown");
    expect(rejected("ERR_TRADE_TIMED_OUT", -7).kind).toBe("unknown");
    expect(rejected("TRADE_RETCODE_TIMEOUT", 10012).kind).toBe("unknown");
    expect(classifyTrade(504, { error: "TimeoutError" }).kind).toBe("unknown");
    expect(classifyTrade(500, null).kind).toBe("unknown");
    expect(classifyTrade(200, { message: "no code" }).kind).toBe("unknown");
  });

  it("refuses a request MetaApi found invalid without retrying it", () => {
    expect(classifyTrade(400, { error: "ValidationError", message: "Validation failed" })).toEqual({
      kind: "rejected",
      code: "ValidationError",
      message: "Validation failed",
      retry: "no",
      retryable: false,
    });
  });
});
