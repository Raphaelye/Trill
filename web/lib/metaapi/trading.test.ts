import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TRILL_MAGIC } from "./api";
import { calculateMargin, readAccountInformation, readSpecification, sendTrade } from "./trading";

/**
 * The trading-API client against a stubbed fetch: what it sends and how it reads each answer.
 * Nothing here reaches MetaApi; lib/execution/metaapi.live.test.ts makes free, read-only calls.
 */

type Call = { url: string; init: RequestInit };
let calls: Call[];

/** Answers the trading-host lookup, then `body` with `status` for everything else. */
function answer(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/servers/mt-client-api")) {
        return new Response(JSON.stringify({ hostname: "mt-client-api-v1", domain: "agiliumtrade.ai" }), { status: 200 });
      }
      return new Response(JSON.stringify(body), { status });
    }),
  );
}

const TARGET = { metaapiAccountId: "mapi-1", region: "london" };

beforeEach(() => {
  calls = [];
  vi.stubEnv("METAAPI_TOKEN", "test-token");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("trading API reads", () => {
  it("reads figures, the demo flag and whether trading is allowed", async () => {
    answer(200, {
      broker: "Exness Technologies Ltd",
      currency: "USD",
      balance: 1000,
      equity: 1000,
      freeMargin: 1000,
      tradeAllowed: true,
      type: "ACCOUNT_TRADE_MODE_DEMO",
    });
    await expect(readAccountInformation(TARGET)).resolves.toEqual({
      broker: "Exness Technologies Ltd",
      currency: "USD",
      balance: 1000,
      equity: 1000,
      freeMargin: 1000,
      isDemo: true,
      tradeAllowed: true,
      investor: false,
    });
    expect(calls.at(-1)?.url).toBe(
      "https://mt-client-api-v1.london.agiliumtrade.ai/users/current/accounts/mapi-1/account-information",
    );
  });

  it("reports an investor-password connection and trading switched off", async () => {
    answer(200, { currency: "USD", balance: 5, tradeAllowed: false, investorMode: true, type: "ACCOUNT_TRADE_MODE_REAL" });
    await expect(readAccountInformation(TARGET)).resolves.toMatchObject({ tradeAllowed: false, investor: true, isDemo: false });
  });

  it("returns null for a symbol the broker doesn't have", async () => {
    answer(404, { error: "NotFoundError", message: "Specified symbol not found" });
    await expect(readSpecification(TARGET, "NOPE")).resolves.toBeNull();
    expect(calls.at(-1)?.url).toContain("/symbols/NOPE/specification");
  });

  it("gives up on margin MetaApi can't work out, instead of blocking the order", async () => {
    answer(500, { error: "InternalError", message: "Failed to calculate order initial margin" });
    await expect(
      calculateMargin(TARGET, { symbol: "XAUUSDm", type: "ORDER_TYPE_BUY", volume: 0.01, openPrice: 3778.95 }),
    ).resolves.toBeNull();
  });

  it("reads a margin of 0 as unknown, not free", async () => {
    answer(200, { margin: 0 });
    await expect(
      calculateMargin(TARGET, { symbol: "XAUUSDm", type: "ORDER_TYPE_BUY", volume: 0.01, openPrice: 3778.95 }),
    ).resolves.toBeNull();
    answer(200, { margin: 7.56 });
    await expect(
      calculateMargin(TARGET, { symbol: "XAUUSDm", type: "ORDER_TYPE_BUY", volume: 0.01, openPrice: 3778.95 }),
    ).resolves.toBe(7.56);
  });
});

describe("sendTrade", () => {
  it("sends the order with Trill's magic number and its clientId", async () => {
    answer(200, { numericCode: 10009, stringCode: "TRADE_RETCODE_DONE", message: "Request completed", orderId: "47137555" });
    const raw = await sendTrade(TARGET, {
      actionType: "ORDER_TYPE_SELL_LIMIT",
      symbol: "XAUUSDm",
      volume: 0.26,
      openPrice: 3928.58,
      stopLoss: 3947.56,
      takeProfit: 3785.22,
      clientId: "TR_0123456789_abcdef0123",
    });
    expect(raw.status).toBe(200);
    const call = calls.at(-1)!;
    expect(call.url).toBe("https://mt-client-api-v1.london.agiliumtrade.ai/users/current/accounts/mapi-1/trade");
    expect(call.init.method).toBe("POST");
    expect(JSON.parse(String(call.init.body))).toEqual({
      actionType: "ORDER_TYPE_SELL_LIMIT",
      symbol: "XAUUSDm",
      volume: 0.26,
      openPrice: 3928.58,
      stopLoss: 3947.56,
      takeProfit: 3785.22,
      clientId: "TR_0123456789_abcdef0123",
      magic: TRILL_MAGIC,
    });
  });
});
