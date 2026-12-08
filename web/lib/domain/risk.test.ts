import { describe, expect, it } from "vitest";
import { DEFAULT_RISK_SETTINGS, type RiskSettings, type TradingAccount } from "./accounts";
import {
  brokerSkip,
  driftPointsFor,
  floorToStep,
  lossPerLot,
  planOrder,
  previewAccount,
  sizePosition,
  type PreviewInput,
} from "./risk";
import type { PriceLevels } from "./signals";
import type { SymbolSpec } from "./symbols";

/** Gold as MetaApi reports it for a USD account: a 0.01 move on one lot is worth $1. */
const XAUUSD: SymbolSpec = {
  symbol: "XAUUSD",
  digits: 2,
  tickSize: 0.01,
  tickValue: 1,
  volumeMin: 0.01,
  volumeStep: 0.01,
  volumeMax: 100,
  stopsLevel: 0,
};

/** The landing page's XAUUSD Short: an 18.98 stop, 1,898 ticks. */
const SHORT: PriceLevels = { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22 };

function account(risk: Partial<RiskSettings> = {}, extra: Partial<TradingAccount> = {}): TradingAccount {
  return {
    id: "ftmo",
    userId: "u",
    metaapiAccountId: "m",
    label: "FTMO Challenge",
    broker: "FTMO",
    server: "FTMO-Server3",
    platform: "mt5",
    risk: { ...DEFAULT_RISK_SETTINGS, riskPct: 0.5, symbolMap: { XAUUSD: "XAUUSD" }, ...risk },
    enabled: true,
    status: "online",
    ...extra,
  };
}

function input(overrides: Partial<PreviewInput> = {}): PreviewInput {
  return {
    account: account(),
    balance: 100_000,
    openTrades: 2,
    dailyLossPct: 0.4,
    symbol: "XAUUSD",
    levels: SHORT,
    spec: XAUUSD,
    ...overrides,
  };
}

describe("sizePosition (PRD §7.1)", () => {
  it("sizes the sample accounts as the app shows them", () => {
    const stop = SHORT.stopLoss - SHORT.entry;
    expect(lossPerLot(stop, XAUUSD)).toBeCloseTo(1898, 6);
    expect(sizePosition(500, stop, XAUUSD)).toBe(0.26);
    expect(sizePosition(250, stop, XAUUSD)).toBe(0.13);
    expect(sizePosition(100, stop, XAUUSD)).toBe(0.05);
    expect(sizePosition(50, stop, XAUUSD)).toBe(0.02);
  });

  it("rounds down to the lot step, never up", () => {
    // $529 buys 0.2787 lots: 0.27, not 0.28, which would risk more than asked.
    expect(sizePosition(529, 18.98, XAUUSD)).toBe(0.27);
  });

  it("keeps an exact multiple of the step despite floating-point error", () => {
    // 0.27 × 1,898 = $512.46. Plain Math.floor on the float gives 0.26.
    expect(sizePosition(512.46, 18.98, XAUUSD)).toBe(0.27);
  });

  it("returns 0 for a zero stop instead of dividing by it", () => {
    expect(sizePosition(500, 0, XAUUSD)).toBe(0);
  });

  it("uses the symbol's own tick value (EURUSD, 230-point stop)", () => {
    const eurusd: SymbolSpec = { ...XAUUSD, symbol: "EURUSD", digits: 5, tickSize: 0.00001 };
    expect(sizePosition(500, 1.0842 - 1.0819, eurusd)).toBe(2.17);
  });
});

describe("floorToStep", () => {
  it("floors to the step and drops float noise", () => {
    expect(floorToStep(0.155, 0.01)).toBe(0.15);
    expect(floorToStep(2.17, 0.01)).toBe(2.17);
    expect(floorToStep(1.37, 0.1)).toBe(1.3);
    expect(floorToStep(7, 1)).toBe(7);
  });
});

describe("previewAccount (PRD §8)", () => {
  it("is ready with lots and risk for an eligible account", () => {
    const preview = previewAccount(input());
    expect(preview).toMatchObject({ kind: "ready", brokerSymbol: "XAUUSD", lots: 0.26, cappedAt: null });
    expect(preview.kind === "ready" && preview.riskAmount).toBeCloseTo(493.48, 2);
  });

  it("reports the broker's own symbol name", () => {
    const preview = previewAccount(input({ account: account({ symbolMap: { XAUUSD: "XAUUSDm" } }) }));
    expect(preview).toMatchObject({ kind: "ready", brokerSymbol: "XAUUSDm" });
  });

  it("never lets the risk taken exceed the account's risk budget", () => {
    for (const balance of [5_000, 10_000, 25_000, 37_513, 100_000, 250_000]) {
      for (const riskPct of [0.25, 0.5, 1, 2]) {
        const preview = previewAccount(input({ balance, account: account({ riskPct }), dailyLossPct: 0 }));
        if (preview.kind === "ready") expect(preview.riskAmount).toBeLessThanOrEqual((balance * riskPct) / 100 + 1e-9);
      }
    }
  });

  describe("account checks", () => {
    it("skips a disabled account", () => {
      expect(previewAccount(input({ account: account({}, { enabled: false }) }))).toEqual({
        kind: "skip",
        code: "ACCOUNT_DISABLED",
        values: undefined,
      });
    });

    it("skips an account whose broker login failed", () => {
      expect(previewAccount(input({ account: account({}, { status: "auth_failed" }) }))).toMatchObject({
        kind: "skip",
        code: "AUTH_FAILED",
      });
    });

    it("skips an offline account", () => {
      expect(previewAccount(input({ account: account({}, { status: "offline" }) }))).toMatchObject({
        kind: "skip",
        code: "ACCOUNT_OFFLINE",
      });
    });

    it("skips when the symbol has no mapping at this broker", () => {
      expect(previewAccount(input({ account: account({ symbolMap: { EURUSD: "EURUSD" } }) }))).toEqual({
        kind: "skip",
        code: "SYMBOL_NOT_FOUND",
        values: { symbol: "XAUUSD" },
      });
    });

    it("skips when there is no market data for the symbol", () => {
      expect(previewAccount(input({ spec: null }))).toMatchObject({ kind: "skip", code: "SYMBOL_NOT_FOUND" });
    });

    it("finds an unmapped symbol in the broker's own list", () => {
      const exness = account({ symbolMap: {} }, { brokerSymbols: ["EURUSDm", "XAUUSDm"] });
      expect(previewAccount(input({ account: exness }))).toMatchObject({ kind: "ready", brokerSymbol: "XAUUSDm" });
    });

    it("starts an idle account whose broker has the symbol, before any market data exists for it", () => {
      const idle = account({ symbolMap: {} }, { status: "idle", brokerSymbols: ["XAUUSDm"] });
      expect(previewAccount(input({ account: idle, spec: null }))).toEqual({ kind: "starting", brokerSymbol: "XAUUSDm" });
    });

    it("starts an idle account whose symbol list hasn't been read yet, but not one whose list lacks it", () => {
      const unread = account({ symbolMap: {} }, { status: "idle", brokerSymbols: [] });
      expect(previewAccount(input({ account: unread, spec: null }))).toEqual({ kind: "starting", brokerSymbol: null });
      const read = account({ symbolMap: {} }, { status: "connecting", brokerSymbols: ["EURUSDm"] });
      expect(previewAccount(input({ account: read, spec: null }))).toMatchObject({ kind: "skip", code: "SYMBOL_NOT_FOUND" });
    });

    it("skips a symbol outside the allowed list, and allows one inside it", () => {
      expect(previewAccount(input({ account: account({ allowedSymbols: ["EURUSD"] }) }))).toMatchObject({
        kind: "skip",
        code: "SYMBOL_NOT_ALLOWED",
      });
      expect(previewAccount(input({ account: account({ allowedSymbols: ["XAUUSD"] }) })).kind).toBe("ready");
    });

    it("skips an account at its open-trade limit", () => {
      expect(previewAccount(input({ openTrades: 5 }))).toEqual({
        kind: "skip",
        code: "MAX_OPEN_TRADES",
        values: { open: 5, max: 5 },
      });
    });

    it("treats idle and connecting accounts as starting, not skipped", () => {
      for (const status of ["idle", "connecting"] as const) {
        expect(previewAccount(input({ account: account({}, { status }) }))).toEqual({
          kind: "starting",
          brokerSymbol: "XAUUSD",
        });
      }
    });

    it("still reports a skip reason for an idle account that couldn't trade anyway", () => {
      const preview = previewAccount(input({ account: account({}, { status: "idle" }), openTrades: 5 }));
      expect(preview).toMatchObject({ kind: "skip", code: "MAX_OPEN_TRADES" });
    });

    it("waits for levels when they aren't valid yet", () => {
      expect(previewAccount(input({ levels: null }))).toEqual({ kind: "needs_levels", brokerSymbol: "XAUUSD" });
    });

    it("skips with ACCOUNT_OFFLINE when there is no balance to size from", () => {
      expect(previewAccount(input({ balance: null }))).toMatchObject({ kind: "skip", code: "ACCOUNT_OFFLINE" });
    });
  });

  describe("level checks", () => {
    // A 10-point stop and a 15-point target: R:R 1.5.
    const RR_1_5: PriceLevels = { entry: 2000, stopLoss: 2010, takeProfit: 1985 };

    it("skips a setup below the account's minimum R:R", () => {
      expect(previewAccount(input({ levels: RR_1_5, account: account({ minRiskReward: 2 }) }))).toEqual({
        kind: "skip",
        code: "RR_BELOW_MIN",
        values: { rr: "1.5", min: "2.0" },
      });
    });

    it("accepts a setup exactly at the minimum", () => {
      const levels: PriceLevels = { entry: 2000, stopLoss: 2010, takeProfit: 1990 };
      expect(previewAccount(input({ levels, account: account({ minRiskReward: 1 }) })).kind).toBe("ready");
    });

    it("skips when SL or TP is inside the broker's stops level", () => {
      const spec = { ...XAUUSD, stopsLevel: 2000 }; // 1,898-point stop < 2,000
      expect(previewAccount(input({ spec }))).toMatchObject({ kind: "skip", code: "SL_TOO_CLOSE" });
    });
  });

  describe("sizing checks", () => {
    it("skips instead of rounding up to the minimum lot", () => {
      // $10 at risk buys 0.005 lots; 0.01 would double the risk the trader chose.
      expect(previewAccount(input({ balance: 1_000, account: account({ riskPct: 1 }) }))).toEqual({
        kind: "skip",
        code: "LOT_BELOW_MIN",
        values: { min: "0.01" },
      });
    });

    it("applies the account's max-lot cap as a warning, with the risk that goes with it", () => {
      const preview = previewAccount(input({ account: account({ maxLot: 0.1 }) }));
      expect(preview).toMatchObject({ kind: "ready", lots: 0.1, cappedAt: 0.1 });
      expect(preview.kind === "ready" && preview.riskAmount).toBeCloseTo(189.8, 2);
    });

    it("floors a cap that isn't on the lot step", () => {
      expect(previewAccount(input({ account: account({ maxLot: 0.155 }) }))).toMatchObject({ lots: 0.15, cappedAt: 0.15 });
    });

    it("applies the broker's max volume as a cap too", () => {
      expect(previewAccount(input({ spec: { ...XAUUSD, volumeMax: 0.2 } }))).toMatchObject({ lots: 0.2, cappedAt: 0.2 });
    });

    it("doesn't report a cap when the size is under it", () => {
      expect(previewAccount(input({ account: account({ maxLot: 5 }) }))).toMatchObject({ lots: 0.26, cappedAt: null });
    });
  });

  describe("daily loss limit (PRD §7.2)", () => {
    it("skips when this trade's loss at SL would pass the limit", () => {
      // 2.8% lost today + $493.48 (0.49%) > 3%.
      expect(previewAccount(input({ dailyLossPct: 2.8 }))).toMatchObject({ kind: "skip", code: "DAILY_LOSS_LIMIT" });
    });

    it("allows a trade that stays under the limit", () => {
      // 2.5% + 0.49% < 3%.
      expect(previewAccount(input({ dailyLossPct: 2.5 })).kind).toBe("ready");
    });

    it("works with a limit set as an amount", () => {
      const limit = { unit: "amount" as const, value: 3_000 };
      expect(previewAccount(input({ dailyLossPct: 2.8, account: account({ maxDailyLoss: limit }) }))).toMatchObject({
        code: "DAILY_LOSS_LIMIT",
      });
      expect(previewAccount(input({ dailyLossPct: 2.5, account: account({ maxDailyLoss: limit }) })).kind).toBe("ready");
    });
  });
});

describe("planOrder (PRD §6.9)", () => {
  const quote = { bid: 3921.4, ask: 3921.6 };

  it("places a sell limit for a Short with Entry above the bid", () => {
    const plan = planOrder("short", 3928.58, quote, 1);
    expect(plan).toMatchObject({ pending: "sell_limit", price: 3921.4, above: true, near: false });
    expect(plan.distance).toBeCloseTo(7.18, 6);
  });

  it("places a sell stop for a Short with Entry below the bid", () => {
    expect(planOrder("short", 3910, quote, 1)).toMatchObject({ pending: "sell_stop", above: false });
  });

  it("measures a Long against the ask: buy limit below it, buy stop above it", () => {
    expect(planOrder("long", 3910, quote, 1)).toMatchObject({ pending: "buy_limit", price: 3921.6 });
    expect(planOrder("long", 3930, quote, 1)).toMatchObject({ pending: "buy_stop", price: 3921.6 });
  });

  it("offers Market or the pending order inside the drift tolerance", () => {
    const plan = planOrder("short", 3928.58, { bid: 3928.1, ask: 3928.3 }, 1);
    expect(plan).toMatchObject({ pending: "sell_limit", near: true });
    expect(plan.distance).toBeCloseTo(0.48, 6);
  });

  it("counts a distance equal to the tolerance as near", () => {
    expect(planOrder("short", 2001, { bid: 2000, ask: 2000.5 }, 1).near).toBe(true);
  });
});

describe("brokerSkip (PRD §8, live checks)", () => {
  const live = { connected: true, investor: false, tradeAllowed: true };

  it("lets a connected, tradable account through", () => {
    expect(brokerSkip(live, { tradable: true })).toBeNull();
    expect(brokerSkip(live, null)).toBeNull();
  });

  it("names the first thing in the way, in the PRD's order", () => {
    expect(brokerSkip(null, null)).toBe("ACCOUNT_OFFLINE");
    expect(brokerSkip({ ...live, connected: false, investor: true }, null)).toBe("ACCOUNT_OFFLINE");
    expect(brokerSkip({ ...live, investor: true, tradeAllowed: false }, null)).toBe("INVESTOR_PASSWORD");
    expect(brokerSkip({ ...live, tradeAllowed: false }, { tradable: false })).toBe("TRADING_NOT_ALLOWED");
    expect(brokerSkip(live, { tradable: false })).toBe("MARKET_CLOSED");
  });
});

describe("driftPointsFor", () => {
  it("uses the account's own tolerance for the symbol when set", () => {
    expect(driftPointsFor({ XAUUSD: 150 }, "XAUUSD", { bid: 3778.75, ask: 3778.95 }, 0.001)).toBe(150);
  });

  it("defaults to about 0.02% of the price, in the symbol's points", () => {
    expect(driftPointsFor({}, "XAUUSD", { bid: 3778.751, ask: 3778.951 }, 0.001)).toBe(756);
    expect(driftPointsFor({}, "EURUSD", { bid: 1.08403, ask: 1.08409 }, 0.00001)).toBe(22);
  });
});
