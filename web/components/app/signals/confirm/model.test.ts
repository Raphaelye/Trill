import { describe, expect, it } from "vitest";
import { tradableSymbols } from "@/lib/app-data/derive";
import { buildSampleData, sampleDraft, sampleMarket, type DraftSample } from "@/lib/app-data/sample";
import type { ConfirmData, LiveAccount, LiveMarket, ParseState } from "@/lib/app-data/types";
import type { ParseResult } from "@/lib/domain/signals";
import { buildModel, startValues, type ConfirmModel, type ModelInput } from "./model";

const NOW = new Date("2026-11-30T14:00:00Z");

/** The app's own sample accounts: FTMO and Exness can trade, IC Markets is at 5/5, Pepperstone is idle. */
function confirmData(kind: DraftSample | null = null): ConfirmData {
  const app = buildSampleData(NOW, "returning");
  const market = sampleMarket(kind);
  return { accounts: app.accounts, plan: app.plan, symbols: tradableSymbols(app.accounts, market), live: false, market };
}

const READ = sampleDraft("read").parse;

function model(overrides: Partial<ModelInput> = {}): ConfirmModel {
  const data = overrides.data ?? confirmData();
  const parse = overrides.parse ?? READ;
  return buildModel({
    data,
    parse,
    direction: "short",
    values: startValues(parse, data.market),
    verified: new Set(),
    picked: new Set(),
    orderChoice: "market",
    paused: false,
    accountMeta: () => "meta",
    live: null,
    ...overrides,
  });
}

/** The values as read, with some fields changed by the trader. */
function typed(changes: Partial<ReturnType<typeof startValues>>, parse: ParseState = READ) {
  return { ...startValues(parse, confirmData().market), ...changes };
}

const row = (m: ConfirmModel, id: string) => m.rows.find((r) => r.id === id)!;
const field = (m: ConfirmModel, key: string) => m.fields.find((f) => f.key === key)!;

function readParse(result: Partial<ParseResult>): ParseState {
  const base = (READ as Extract<ParseState, { status: "read" }>).result;
  return { status: "read", result: { ...base, ...result } };
}

describe("startValues", () => {
  it("fills the form with what the reader returned", () => {
    expect(startValues(READ, confirmData().market)).toEqual({
      symbol: "XAUUSD",
      entry: "3928.58",
      stopLoss: "3947.56",
      takeProfit: "3786.22",
    });
  });

  it("writes prices at the symbol's precision", () => {
    const parse = readParse({ symbol: "EURUSD", entry: 1.0842, stopLoss: 1.0819, takeProfit: 1.08995 });
    expect(startValues(parse, confirmData().market)).toMatchObject({ entry: "1.08420", stopLoss: "1.08190" });
  });

  it("leaves unreadable fields and unread charts blank", () => {
    expect(startValues(readParse({ takeProfit: null }), confirmData().market).takeProfit).toBe("");
    expect(startValues({ status: "unavailable" }, confirmData().market)).toEqual({
      symbol: "",
      entry: "",
      stopLoss: "",
      takeProfit: "",
    });
  });
});

describe("the sample XAUUSD Short as read", () => {
  const m = model();

  it("sizes the accounts that can trade it", () => {
    expect(row(m, "ftmo")).toMatchObject({ ready: true, lots: 0.26, chip: { label: "Ready", tone: "on" } });
    expect(row(m, "ftmo").riskAmount).toBeCloseTo(493.48, 2);
    expect(row(m, "exness")).toMatchObject({ ready: true, lots: 0.13, meta: "meta · trades as XAUUSDm" });
    expect(m.readyIds).toEqual(["ftmo", "exness"]);
  });

  it("keeps accounts that can't trade it listed, with the reason (PRD §8)", () => {
    expect(row(m, "icmarkets")).toMatchObject({
      ready: false,
      chip: { label: "Skipped" },
      note: { text: "Maximum open trades reached (5/5).", action: "Close a trade or raise the cap." },
    });
    expect(row(m, "pepperstone")).toMatchObject({
      ready: false,
      chip: { label: "Not ready" },
      note: { text: "Starting for this signal. It was idle to save cost." },
    });
  });

  it("ticks nothing for the trader (PRD §20.2)", () => {
    expect(m.picked).toEqual([]);
    expect(m.blocked).toBe("Tick at least one ready account.");
    expect(m.blockedProblem).toBe(false);
  });

  it("works out the stop, target, R:R and order type", () => {
    expect(m.stats).toMatchObject({ stopPoints: 1898, targetPoints: 14236 });
    // Target 142.36 over stop 18.98; the screen shows it as 7.5.
    expect(m.stats?.rr).toBeCloseTo(142.36 / 18.98, 9);
    expect(m.plan).toMatchObject({ pending: "sell_limit", near: false });
    expect(m.orderType).toBe("sell_limit");
  });

  it("marks nothing on fields that were read confidently", () => {
    expect(m.fields.map((f) => f.note)).toEqual([null, null, null, null]);
  });
});

describe("ticking and totals", () => {
  it("adds the risk of the ticked accounts and lets Execute go", () => {
    const m = model({ picked: new Set(["ftmo", "exness"]), values: typed({ takeProfit: "3785.22" }) });
    expect(m.picked.map((r) => r.id)).toEqual(["ftmo", "exness"]);
    expect(m.totalRisk).toBeCloseTo(740.22, 2);
    expect(m.currency).toBe("USD");
    expect(m.blocked).toBeNull();
  });

  it("never counts an account that can't trade, even if its id is ticked", () => {
    const m = model({ picked: new Set(["icmarkets", "pepperstone"]) });
    expect(m.picked).toEqual([]);
    expect(m.totalRisk).toBe(0);
  });

  it("drops a ticked account the moment an edit makes it ineligible", () => {
    // TP 3920.00 gives R:R 0.45, under every account's 1.0 minimum.
    const m = model({ picked: new Set(["ftmo", "exness"]), values: typed({ takeProfit: "3920.00" }) });
    expect(row(m, "ftmo")).toMatchObject({
      ready: false,
      checked: false,
      note: { text: "R:R 0.5 is below this account's minimum (1.0)." },
    });
    expect(m.readyIds).toEqual([]);
    expect(m.blocked).toBe("No account can take this signal. The reasons are under each account.");
    expect(m.blockedProblem).toBe(true);
  });

  it("blocks Execute while execution is paused", () => {
    const m = model({ picked: new Set(["ftmo"]), paused: true });
    expect(m.blocked).toBe("Execution is paused. Resume it to execute.");
    expect(m.blockedProblem).toBe(true);
  });
});

describe("levels against the tab (PRD §6.6)", () => {
  it("offers to switch tab when the numbers fit the other direction", () => {
    const m = model({ direction: "long" });
    expect(m.check).toEqual({ kind: "other_direction", other: "short" });
    expect(m.levels).toBeNull();
    expect(m.stats).toBeNull();
    expect(m.orderType).toBeNull();
    expect(row(m, "ftmo")).toMatchObject({ ready: false, chip: { label: "Needs levels" } });
    expect(m.blocked).toBe("Fix the levels to continue.");
  });
});

describe("fields", () => {
  it("edits show what the reader returned, with Undo", () => {
    const m = model({ values: typed({ takeProfit: "3785.22" }) });
    expect(field(m, "takeProfit")).toMatchObject({
      tone: "edited",
      note: { tone: "edited", text: "Edited. Trill read 3,786.22.", action: "undo" },
    });
  });

  it("rejects text that isn't a price", () => {
    const m = model({ values: typed({ entry: "39two8" }) });
    expect(field(m, "entry")).toMatchObject({
      invalid: true,
      note: { tone: "error", text: "Enter a price in numbers, like 3928.58." },
    });
    expect(m.blocked).toBe("Fix the marked fields to continue.");
    expect(m.blockedProblem).toBe(true);
  });

  it("holds prices to the symbol's precision", () => {
    const m = model({ values: typed({ entry: "3928.585" }) });
    expect(field(m, "entry").note?.text).toBe("XAUUSD is priced to 2 decimals.");
  });

  it("accepts thousands separators", () => {
    const m = model({ values: typed({ entry: "3,928.58" }) });
    expect(field(m, "entry").note).toBeNull();
    expect(m.levels?.entry).toBe(3928.58);
  });

  it("rejects a symbol none of the accounts trade, and waits on every account", () => {
    const m = model({ values: typed({ symbol: "BTCUSD" }) });
    expect(field(m, "symbol").note?.text).toBe("BTCUSD isn't on any of your accounts. Pick a symbol from the list.");
    expect(m.rows.every((r) => r.chip.label === "Needs levels")).toBe(true);
  });

  it("reads a lowercase symbol as the same symbol", () => {
    expect(field(model({ values: typed({ symbol: "xauusd" }) }), "symbol").note).toBeNull();
  });

  it("flags a level far from the live price, even after an edit", () => {
    const m = model({ values: typed({ entry: "4500", stopLoss: "4520", takeProfit: "4400" }) });
    expect(field(m, "entry")).toMatchObject({
      tone: "attention",
      note: { tone: "warning", text: "Far from the current price (3,921.50). Check the digits.", action: "undo" },
    });
    // A warning, not a block: the trader may know better than a stale quote.
    expect(m.blocked).toBe("Tick at least one ready account.");
  });
});

describe("reading and fallbacks (PRD §9.1)", () => {
  it("asks to verify a low-confidence digit until the trader accepts or edits it", () => {
    const parse = sampleDraft("verify").parse;
    const asRead = model({ parse });
    expect(field(asRead, "stopLoss")).toMatchObject({
      tone: "attention",
      note: { text: "Please verify. Trill wasn't sure of a digit.", action: "verify" },
    });
    // Not a block: the levels are complete and valid.
    expect(asRead.levels).not.toBeNull();

    expect(field(model({ parse, verified: new Set(["stopLoss"]) }), "stopLoss").note).toBeNull();
    expect(field(model({ parse, values: typed({ stopLoss: "3947.57" }, parse) }), "stopLoss").note).toMatchObject({
      tone: "edited",
      text: "Edited. Trill read 3,947.56.",
    });
  });

  it("marks fields the reader couldn't read", () => {
    const parse = readParse({ symbol: null, takeProfit: null });
    const m = model({ parse });
    expect(field(m, "takeProfit").note?.text).toBe("Trill couldn't read this. Enter it from the chart.");
    expect(field(m, "symbol").note?.text).toBe("Trill couldn't read the symbol. Pick it from the list.");
    expect(m.blocked).toBe("Enter the symbol, Entry, SL and TP to continue.");
  });

  it("starts manual entry blank, with nothing marked, when the reader is unavailable", () => {
    const m = model({ parse: { status: "unavailable" } });
    expect(m.fields.every((f) => f.value === "" && f.note === null && f.tone === "plain")).toBe(true);
    expect(m.blocked).toBe("Enter the symbol, Entry, SL and TP to continue.");
    expect(m.blockedProblem).toBe(false);
  });

  it("waits while the chart is being read", () => {
    expect(model({ parse: { status: "reading" } }).blocked).toBe("Waiting for Trill to read the chart.");
  });
});

describe("order type near the price (PRD §6.9, §20.3)", () => {
  const data = confirmData("near");

  it("lets the trader pick Market or the pending order", () => {
    expect(model({ data }).plan?.near).toBe(true);
    expect(model({ data, orderChoice: "market" }).orderType).toBe("market");
    expect(model({ data, orderChoice: "pending" }).orderType).toBe("sell_limit");
  });
});

describe("live figures from the brokers (PRD §6.7, §7.1)", () => {
  /** The sample accounts as the trader's own: no sample market, figures from each broker. */
  function liveData(): ConfirmData {
    const app = buildSampleData(NOW, "returning");
    return { accounts: app.accounts, plan: app.plan, symbols: ["EURUSD", "XAUUSD"], live: true, market: {} };
  }

  const GOLD = sampleMarket(null).XAUUSD;
  /** Exness quotes gold to 3 decimals, a tick of 0.001 worth $0.10 a lot. */
  const EXNESS_GOLD = {
    ...GOLD,
    spec: { ...GOLD.spec, digits: 3, tickSize: 0.001, tickValue: 0.1 },
    driftPoints: 1000,
    tradable: true,
  };

  function account(overrides: Partial<LiveAccount> = {}): LiveAccount {
    return {
      reached: true,
      connected: true,
      investor: false,
      tradeAllowed: true,
      balance: 100_000,
      openTrades: 0,
      dailyLossPct: 0,
      market: { ...GOLD, tradable: true },
      ...overrides,
    };
  }

  const reading = (accounts: Record<string, LiveAccount>): LiveMarket => ({ symbol: "XAUUSD", accounts });

  it("checks each online account until its broker has answered", () => {
    const m = model({ data: liveData(), live: null });
    expect(row(m, "ftmo").chip.label).toBe("Checking…");
    expect(m.market).toBeNull();
    expect(m.blocked).toBe("Getting live prices from your accounts…");
    expect(m.blockedProblem).toBe(false);
    // An idle account isn't read: it starts for the signal instead.
    expect(row(m, "pepperstone").preview.kind).toBe("starting");
  });

  it("sizes every account with its own broker's figures", () => {
    const m = model({
      data: liveData(),
      live: reading({
        ftmo: account({ balance: 50_000 }),
        exness: account({ balance: 25_000, market: EXNESS_GOLD }),
        icmarkets: account({ balance: 10_000, openTrades: 1 }),
      }),
    });
    // 0.5% of 50,000 is $250 over a 1,898-tick stop at $1 a tick: 0.13 lots.
    expect(row(m, "ftmo")).toMatchObject({ ready: true, lots: 0.13 });
    // 1% of 25,000 is $250 over 18,980 ticks at $0.10: 0.13 lots, Exness's own tick.
    expect(row(m, "exness")).toMatchObject({ ready: true, lots: 0.13 });
    // The live open-trade count replaces the saved one (5/5 in the sample).
    expect(row(m, "icmarkets").ready).toBe(true);
    // Levels must fit every broker: the lowest precision wins.
    expect(m.digits).toBe(2);
    expect(m.blocked).toBe("Tick at least one ready account.");
  });

  it("skips what only the broker can tell: offline, read-only, closed market", () => {
    const m = model({
      data: liveData(),
      live: reading({
        ftmo: account({ connected: false }),
        exness: account({ investor: true }),
        icmarkets: account({ market: { ...GOLD, tradable: false } }),
      }),
    });
    expect(row(m, "ftmo").preview).toMatchObject({ kind: "skip", code: "ACCOUNT_OFFLINE" });
    expect(row(m, "exness").preview).toMatchObject({ kind: "skip", code: "INVESTOR_PASSWORD" });
    expect(row(m, "icmarkets").preview).toMatchObject({ kind: "skip", code: "MARKET_CLOSED" });
  });

  it("treats an account the broker couldn't be asked about as offline", () => {
    const m = model({ data: liveData(), live: reading({ ftmo: account({ reached: false }) }) });
    expect(row(m, "ftmo").preview).toMatchObject({ kind: "skip", code: "ACCOUNT_OFFLINE" });
  });

  it("waits for started accounts when none can trade yet", () => {
    const data = liveData();
    data.accounts = data.accounts.filter((a) => a.account.id === "pepperstone");
    const m = model({ data, live: reading({}) });
    expect(m.blocked).toBe("Waiting for your accounts to come online. This can take 10 minutes or more.");
  });

  it("ignores a reading for another symbol", () => {
    const m = model({ data: liveData(), live: { symbol: "EURUSD", accounts: { ftmo: account() } } });
    expect(row(m, "ftmo").chip.label).toBe("Checking…");
  });
});
