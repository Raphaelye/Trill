import { describe, expect, it } from "vitest";
import { DEFAULT_RISK_SETTINGS, type TradingAccount } from "@/lib/domain/accounts";
import type { PriceLevels } from "@/lib/domain/signals";
import type { AccountState, SymbolMarket } from "./broker";
import { decideOrder, type RunCheck } from "./decide";

/** The landing page's XAUUSD Short, sent as a sell limit while gold trades at 3,921.40 / 3,921.60. */
const SHORT: PriceLevels = { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22 };

const GOLD: SymbolMarket = {
  spec: { symbol: "XAUUSD", digits: 2, tickSize: 0.01, tickValue: 1, volumeMin: 0.01, volumeStep: 0.01, volumeMax: 100, stopsLevel: 0 },
  quote: { bid: 3921.4, ask: 3921.6 },
  tradable: true,
  driftPoints: 100,
};

const ACCOUNT: TradingAccount = {
  id: "acc-1",
  userId: "u",
  metaapiAccountId: "m",
  label: "FTMO Challenge",
  broker: "FTMO",
  server: "FTMO-Server3",
  platform: "mt5",
  risk: { ...DEFAULT_RISK_SETTINGS, riskPct: 0.5, symbolMap: { XAUUSD: "XAUUSD.r" } },
  enabled: true,
  status: "idle",
};

const STATE: AccountState = {
  connected: true,
  tradeAllowed: true,
  investor: false,
  balance: 100_000,
  freeMargin: 96_000,
  currency: "USD",
  openTrades: 2,
  dailyLossPct: 0.4,
};

function check(overrides: Partial<RunCheck> = {}): RunCheck {
  return {
    direction: "short",
    symbol: "XAUUSD",
    levels: SHORT,
    orderType: "sell_limit",
    account: ACCOUNT,
    state: STATE,
    market: GOLD,
    clientId: "t0123456789abcde",
    ...overrides,
  };
}

describe("decideOrder: the run-time re-check (PRD §6.9, §8)", () => {
  it("sizes the order again from the broker's balance and sends the confirmed type", () => {
    const decision = decideOrder(check());
    expect(decision).toEqual({
      kind: "send",
      lots: 0.26,
      riskAmount: expect.closeTo(493.48, 6),
      order: {
        symbol: "XAUUSD",
        brokerSymbol: "XAUUSD.r",
        direction: "short",
        type: "sell_limit",
        volume: 0.26,
        openPrice: 3928.58,
        stopLoss: 3947.56,
        takeProfit: 3785.22,
        clientId: "t0123456789abcde",
      },
    });
  });

  it("uses the balance now, not the one the trader saw: a smaller balance means fewer lots", () => {
    const decision = decideOrder(check({ state: { ...STATE, balance: 50_000 } }));
    expect(decision).toMatchObject({ kind: "send", lots: 0.13 });
  });

  it("trusts the broker's connection over the saved status (idle when confirmed, connected now)", () => {
    expect(decideOrder(check()).kind).toBe("send");
  });

  it("skips in the order of PRD §8", () => {
    expect(decideOrder(check({ account: { ...ACCOUNT, enabled: false } }))).toMatchObject({ code: "ACCOUNT_DISABLED" });
    expect(decideOrder(check({ state: { ...STATE, connected: false } }))).toMatchObject({ code: "ACCOUNT_OFFLINE" });
    expect(decideOrder(check({ state: { ...STATE, investor: true } }))).toMatchObject({ code: "INVESTOR_PASSWORD" });
    expect(decideOrder(check({ state: { ...STATE, tradeAllowed: false } }))).toMatchObject({ code: "TRADING_NOT_ALLOWED" });
    expect(decideOrder(check({ market: null }))).toMatchObject({ code: "SYMBOL_NOT_FOUND", values: { symbol: "XAUUSD" } });
    expect(decideOrder(check({ state: { ...STATE, openTrades: 5 } }))).toMatchObject({
      code: "MAX_OPEN_TRADES",
      values: { open: 5, max: 5 },
    });
    expect(decideOrder(check({ state: { ...STATE, dailyLossPct: 2.9 } }))).toMatchObject({ code: "DAILY_LOSS_LIMIT" });
    expect(decideOrder(check({ state: { ...STATE, balance: 1_000 } }))).toMatchObject({ code: "LOT_BELOW_MIN" });
    expect(decideOrder(check({ market: { ...GOLD, tradable: false } }))).toMatchObject({ code: "MARKET_CLOSED" });
  });

  it("skips a market order once the price has drifted past the tolerance", () => {
    const near = { ...GOLD, quote: { bid: 3928.1, ask: 3928.3 } };
    expect(decideOrder(check({ orderType: "market", market: near }))).toMatchObject({
      kind: "send",
      order: { type: "market", openPrice: null },
    });
    // 7.18 away = 718 points, past the 100-point tolerance.
    expect(decideOrder(check({ orderType: "market" }))).toEqual({
      kind: "skip",
      code: "PRICE_DRIFTED",
      values: { points: 718 },
    });
  });

  it("never turns a pending order into another type when the price crosses Entry", () => {
    // Gold has risen through Entry: a sell limit there would now be a sell stop.
    const crossed = { ...GOLD, quote: { bid: 3940, ask: 3940.2 } };
    expect(decideOrder(check({ market: crossed }))).toMatchObject({ kind: "skip", code: "PRICE_DRIFTED" });
  });
});
