import { describe, expect, it } from "vitest";
import { formatHeld, formatR, journalView, type JournalData, type JournalLeg, type JournalTrade } from "./journal";
import { sampleJournalTrades } from "./journalSample";

/**
 * The figures were checked line by line against the design canvas's own logic (Analytics.dc.html,
 * 2026-12-18) for every period, account and grouping; these pin a few of them.
 */
const NOW = new Date("2026-12-16T23:59:59.999Z");
const ACCOUNTS = [
  { id: "ftmo", label: "FTMO Challenge", isDemo: false, riskPct: 0.5 },
  { id: "exness", label: "Exness Live", isDemo: false, riskPct: 1 },
  { id: "icmarkets", label: "IC Markets Raw", isDemo: true, riskPct: 1 },
  { id: "pepperstone", label: "Pepperstone Razor", isDemo: false, riskPct: 1 },
];
const sample = (kind: "busy" | "few" | "none"): JournalData => ({
  now: NOW.toISOString(),
  timeZone: "UTC",
  accounts: ACCOUNTS,
  trades: sampleJournalTrades(NOW, kind),
});

describe("journalView on the design's sample", () => {
  const view = journalView(sample("busy"), { range: 30, scope: "live", by: "account", show: "all" });

  it("adds up the last 30 days of live accounts", () => {
    expect(view.total).toBe("+7.9R");
    expect(view.totalNote).toBe("+$5,511.32 after commission and swap, from 24 closed trades.");
    expect(view.change).toBe("The 30 days before made +0.6R.");
    expect(view.keyRows.map((k) => k.value)).toEqual(["46%", "+1.90R", "−1.00R", "+0.33R", "−3.1R"]);
    expect(view.trades.counts).toEqual({ all: 24, won: 11, lost: 13 });
  });

  it("counts open trades only as risk still at stake", () => {
    expect(view.risk.note).toBe(
      "The most you risked on one trade was $795.91, on XAUUSD on 18 Nov. 2 trades are open now, with $1,243.74 at risk.",
    );
  });

  it("lists the demo account last, marked, when grouping by account", () => {
    expect(view.groups.rows.map((g) => [g.name, g.sub, g.total])).toEqual([
      ["FTMO Challenge", null, "+8.9R"],
      ["Exness Live", null, "+4.4R"],
      ["Pepperstone Razor", null, "+0.7R"],
      ["IC Markets Raw", "Demo, not in the totals", "+1.1R"],
    ]);
    expect(view.groups.note).not.toBeNull();
  });

  it("shows counts, not percentages, for a handful of trades, and offers no Account grouping for one account", () => {
    const few = journalView(sample("few"), { range: 30, scope: "icmarkets", by: "account", show: "all" });
    expect(few.scopeLabel).toBe("IC Markets Raw · Demo");
    expect(few.byOptions.map((b) => b.id)).toEqual(["symbol", "direction", "day"]);
    expect(few.groups.head).toBe("Symbol");
    expect(few.change).toBeNull();
  });

  it("says why it's empty", () => {
    expect(journalView(sample("none"), { range: 30, scope: "live", by: "symbol", show: "all" }).empty).toMatchObject({
      title: "No closed trades yet",
      canStart: true,
    });
    expect(journalView(sample("busy"), { range: 7, scope: "pepperstone", by: "symbol", show: "all" }).empty).toMatchObject({
      title: "No trades closed in the last 7 days",
      canStart: false,
    });
  });
});

describe("journalView rules", () => {
  const leg = (over: Partial<JournalLeg>): JournalLeg => ({
    accountId: "a",
    accountLabel: "A",
    isDemo: false,
    currency: "USD",
    riskAmount: 100,
    balanceAtSend: 10_000,
    state: "closed",
    openedAt: "2026-12-15T09:00:00.000Z",
    closedAt: "2026-12-15T12:00:00.000Z",
    closePrice: 1.1,
    closeReason: "take_profit",
    result: 200,
    ...over,
  });
  const trade = (legs: JournalLeg[], over: Partial<JournalTrade> = {}): JournalTrade => ({
    signalId: "s1",
    symbol: "EURUSD",
    direction: "long",
    timeframe: "1H",
    priceDigits: 5,
    entry: 1.1,
    stopLoss: 1.099,
    takeProfit: 1.102,
    note: "",
    legs,
    ...over,
  });
  const data = (trades: JournalTrade[]): JournalData => ({
    now: NOW.toISOString(),
    timeZone: "UTC",
    accounts: [
      { id: "a", label: "A", isDemo: false, riskPct: 1 },
      { id: "b", label: "B", isDemo: false, riskPct: 1 },
    ],
    trades,
  });
  const filters = { range: 30, scope: "live", by: "symbol", show: "all" } as const;

  it("counts a trade on several accounts once, at the average of their R", () => {
    const view = journalView(data([trade([leg({}), leg({ accountId: "b", accountLabel: "B", riskAmount: 50, result: -50 })])]), filters);
    expect(view.total).toBe("+0.5R"); // (+2R and −1R) / 2
    expect(view.trades.rows[0].legs.map((l) => l.r)).toEqual(["+2.00R", "−1.00R"]);
  });

  it("waits until every leg has closed", () => {
    const view = journalView(data([trade([leg({}), leg({ accountId: "b", state: "open", closedAt: null, result: null })])]), filters);
    expect(view.trades.counts.all).toBe(0);
    expect(view.risk.note).toBe("1 trade is open now, with $100.00 at risk.");
  });

  it("leaves money out when accounts use different currencies, but still counts R", () => {
    const view = journalView(data([trade([leg({}), leg({ accountId: "b", currency: "EUR" })])]), filters);
    expect(view.total).toBe("+2.0R");
    expect(view.totalNote).toBe("From 1 closed trade, after commission and swap.");
  });

  it("skips orders with no risk recorded", () => {
    expect(journalView(data([trade([leg({ riskAmount: 0 })])]), filters).empty?.title).toBe("No closed trades yet");
  });

  it("shows the trader's own note, the edited one first", () => {
    const one = data([trade([leg({})], { note: "Saved" })]);
    expect(journalView(one, filters).trades.rows[0].note).toBe("Saved");
    expect(journalView(one, filters, { s1: "Edited" }).trades.rows[0].note).toBe("Edited");
  });
});

describe("formatting", () => {
  it("signs R with a true minus and drops the sign at zero", () => {
    expect(formatR(1.234)).toBe("+1.2R");
    expect(formatR(-1, 2)).toBe("−1.00R");
    expect(formatR(-0.01)).toBe("0.0R");
  });

  it("says how long a trade was held", () => {
    const at = new Date("2026-12-15T09:00:00.000Z");
    expect(formatHeld(at, new Date("2026-12-15T09:45:00.000Z"))).toBe("45 min");
    expect(formatHeld(at, new Date("2026-12-15T12:12:00.000Z"))).toBe("3 h 12 min");
    expect(formatHeld(at, new Date("2026-12-17T13:00:00.000Z"))).toBe("2 d 4 h");
  });
});
