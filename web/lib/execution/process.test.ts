import { describe, expect, it } from "vitest";
import { DEFAULT_RISK_SETTINGS } from "@/lib/domain/accounts";
import {
  BrokerUnavailableError,
  type AccountState,
  type Broker,
  type FoundOrder,
  type OrderRequest,
  type PlaceResult,
  type SymbolMarket,
} from "./broker";
import type { JobUpdate } from "./outcome";
import { processJob, type ClaimedJob, type JobContext, type JobStore, type SentFigures } from "./process";

/**
 * The job processor with the database and the broker stood in for. What matters most here: an
 * order is never sent twice on a guess, and every write needs the job's lease.
 */

const NOW = new Date("2026-12-07T10:00:05Z");

const GOLD: SymbolMarket = {
  spec: { symbol: "XAUUSD", digits: 2, tickSize: 0.01, tickValue: 1, volumeMin: 0.01, volumeStep: 0.01, volumeMax: 100, stopsLevel: 0 },
  quote: { bid: 3921.4, ask: 3921.6 },
  tradable: true,
  driftPoints: 100,
};

const STATE: AccountState = {
  connected: true,
  tradeAllowed: true,
  investor: false,
  balance: 100_000,
  freeMargin: 96_000,
  currency: "USD",
  openTrades: 0,
  dailyLossPct: 0,
};

function context(overrides: Partial<JobContext> = {}): JobContext {
  return {
    userId: "u",
    paused: false,
    direction: "short",
    symbol: "XAUUSD",
    levels: { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22 },
    account: {
      settings: {
        id: "acc-1",
        userId: "u",
        metaapiAccountId: "m",
        label: "FTMO Challenge",
        broker: "FTMO",
        server: "FTMO-Server3",
        platform: "mt5",
        risk: { ...DEFAULT_RISK_SETTINGS, riskPct: 0.5, symbolMap: { XAUUSD: "XAUUSD" } },
        enabled: true,
        status: "online",
      },
      broker: { id: "acc-1", metaapiAccountId: "m", region: "london", status: "online", balance: 100_000, freeMargin: 96_000, currency: "USD" },
    },
    ...overrides,
  };
}

function job(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return {
    id: "exec-1",
    leaseId: "lease-1",
    prior: "queued",
    attempts: 1,
    queuedAt: new Date("2026-12-07T10:00:00Z"),
    sentAt: null,
    clientId: "t0123456789abcde",
    orderType: "sell_limit",
    signalId: "sig-1",
    accountId: "acc-1",
    ...overrides,
  };
}

/** Records every write; `leaseLost` makes them all fail as if another worker held the job. */
function memoryStore(ctx: JobContext | null, { leaseLost = false } = {}) {
  const writes: { sent: SentFigures[]; finished: JobUpdate[]; settled: string[] } = { sent: [], finished: [], settled: [] };
  const store: JobStore = {
    context: async () => ctx,
    markSent: async (_job, figures) => {
      if (leaseLost) return false;
      writes.sent.push(figures);
      return true;
    },
    finish: async (_job, update) => {
      if (leaseLost) return false;
      writes.finished.push(update);
      return true;
    },
    settleSignal: async (signalId) => {
      writes.settled.push(signalId);
    },
  };
  return { store, writes };
}

interface Script {
  state?: () => Promise<AccountState>;
  place?: (order: OrderRequest) => Promise<PlaceResult>;
  find?: () => Promise<FoundOrder | null>;
  margin?: number | null;
  /** The broker's symbol names; without it the broker can't list them. */
  symbols?: string[];
}

function scriptedBroker(script: Script = {}) {
  const calls = { placed: [] as OrderRequest[], looked: 0, markets: [] as string[] };
  const broker: Broker = {
    name: "scripted",
    accountState: script.state ?? (async () => STATE),
    market: async (_account, _symbol, brokerSymbol) => {
      calls.markets.push(brokerSymbol);
      return GOLD;
    },
    ...(script.margin !== undefined ? { requiredMargin: async () => script.margin ?? null } : {}),
    ...(script.symbols ? { symbols: async () => script.symbols as string[] } : {}),
    placeOrder: async (_account, order) => {
      calls.placed.push(order);
      return script.place ? script.place(order) : { kind: "placed", orderId: "481" };
    },
    findOrder: async () => {
      calls.looked++;
      return script.find ? script.find() : null;
    },
  };
  return { broker, calls };
}

async function run(j: ClaimedJob, ctx: JobContext | null, script: Script = {}, options: { leaseLost?: boolean; timeoutMs?: number } = {}) {
  const { store, writes } = memoryStore(ctx, options);
  const { broker, calls } = scriptedBroker(script);
  await processJob(j, { store, broker, now: () => NOW, timeoutMs: options.timeoutMs });
  return { writes, calls };
}

describe("processJob", () => {
  it("re-checks, writes sentAt with the run-time figures, sends, and records the order", async () => {
    const { writes, calls } = await run(job(), context());
    expect(writes.sent).toEqual([{ brokerSymbol: "XAUUSD", lotSize: 0.26, riskAmount: expect.closeTo(493.48, 6), balanceAtSend: 100_000 }]);
    expect(calls.placed).toHaveLength(1);
    expect(calls.placed[0]).toMatchObject({ type: "sell_limit", volume: 0.26, openPrice: 3928.58, clientId: "t0123456789abcde" });
    expect(writes.finished).toEqual([expect.objectContaining({ kind: "finish", status: "placed", brokerOrderId: "481" })]);
    expect(writes.settled).toEqual(["sig-1"]);
  });

  it("skips without sending while execution is paused", async () => {
    const { writes, calls } = await run(job(), context({ paused: true }));
    expect(calls.placed).toHaveLength(0);
    expect(writes.finished).toEqual([expect.objectContaining({ status: "skipped", code: { kind: "skip", code: "EXECUTION_PAUSED" } })]);
  });

  it("skips on the run-time re-check without sending", async () => {
    const { writes, calls } = await run(job(), context(), { state: async () => ({ ...STATE, openTrades: 5 }) });
    expect(calls.placed).toHaveLength(0);
    expect(writes.sent).toHaveLength(0);
    expect(writes.finished[0]).toMatchObject({ status: "skipped", code: { code: "MAX_OPEN_TRADES" } });
  });

  it("skips for margin when the broker says the order needs more than is free", async () => {
    const { writes, calls } = await run(job(), context(), { margin: 120_000 });
    expect(calls.placed).toHaveLength(0);
    expect(writes.finished[0]).toMatchObject({ status: "skipped", code: { code: "INSUFFICIENT_MARGIN" } });
  });

  it("sends when the broker can't work out the margin, leaving the check to the broker", async () => {
    const { calls } = await run(job(), context(), { margin: null });
    expect(calls.placed).toHaveLength(1);
  });

  it("finds an unmapped symbol in the broker's own list, asking for the list if Trill has none", async () => {
    const ctx = context();
    ctx.account!.settings = { ...ctx.account!.settings, risk: { ...ctx.account!.settings.risk, symbolMap: {} }, brokerSymbols: [] };
    const { writes, calls } = await run(job(), ctx, { symbols: ["EURUSDm", "XAUUSDm", "XAUUSD247m"] });
    expect(calls.markets).toEqual(["XAUUSDm"]);
    expect(writes.sent[0]).toMatchObject({ brokerSymbol: "XAUUSDm" });
    expect(calls.placed[0]).toMatchObject({ symbol: "XAUUSD", brokerSymbol: "XAUUSDm" });
  });

  it("skips an account whose broker has no such symbol, without sending", async () => {
    const ctx = context();
    ctx.account!.settings = { ...ctx.account!.settings, risk: { ...ctx.account!.settings.risk, symbolMap: {} }, brokerSymbols: ["EURUSDm"] };
    const { writes, calls } = await run(job(), ctx);
    expect(calls.placed).toHaveLength(0);
    expect(writes.finished[0]).toMatchObject({ status: "skipped", code: { code: "SYMBOL_NOT_FOUND" } });
  });

  it("skips an account the broker reports offline, without asking for prices", async () => {
    const { writes, calls } = await run(job(), context(), { state: async () => ({ ...STATE, connected: false }) });
    expect(calls.markets).toHaveLength(0);
    expect(writes.finished[0]).toMatchObject({ status: "skipped", code: { code: "ACCOUNT_OFFLINE" } });
  });

  it("waits when the broker can't be reached before sending, with nothing sent", async () => {
    const { writes, calls } = await run(job(), context(), {
      state: async () => {
        throw new Error("ECONNRESET");
      },
    });
    expect(calls.placed).toHaveLength(0);
    expect(writes.finished[0]).toMatchObject({ kind: "again", status: "delayed" });
    expect(writes.settled).toHaveLength(0);
  });

  it("waits when placing is refused as unavailable (nothing was placed)", async () => {
    const { writes } = await run(job(), context(), {
      place: async () => {
        throw new BrokerUnavailableError();
      },
    });
    expect(writes.finished[0]).toMatchObject({ kind: "again", status: "delayed" });
  });

  describe("a lost answer is looked up, never resent", () => {
    it("records the order when the lookup finds it", async () => {
      const { writes, calls } = await run(
        job(),
        context(),
        {
          place: () => new Promise(() => {}),
          find: async () => ({ orderId: "777", filled: false, fillPrice: null }),
        },
        { timeoutMs: 20 },
      );
      expect(calls.placed).toHaveLength(1);
      expect(calls.looked).toBe(1);
      expect(writes.finished[0]).toMatchObject({ status: "placed", brokerOrderId: "777" });
    });

    it("is unconfirmed when the broker has no such order, and keeps sentAt for the retry", async () => {
      const { writes, calls } = await run(job(), context(), { place: () => new Promise(() => {}) }, { timeoutMs: 20 });
      expect(calls.placed).toHaveLength(1);
      expect(writes.finished[0]).toMatchObject({ status: "unconfirmed", retryable: true });
      expect((writes.finished[0] as { clearSent?: boolean }).clearSent).toBeFalsy();
    });

    it("treats a thrown error while placing the same way", async () => {
      const { writes, calls } = await run(job(), context(), {
        place: async () => {
          throw new Error("socket hang up");
        },
      });
      expect(calls.placed).toHaveLength(1);
      expect(calls.looked).toBe(1);
      expect(writes.finished[0]).toMatchObject({ status: "unconfirmed" });
    });
  });

  describe("a job taken again after its worker stopped mid-send", () => {
    const stuck = job({ prior: "placing", sentAt: new Date("2026-12-07T10:00:02Z"), attempts: 2 });

    it("records the order the first worker placed", async () => {
      const { writes, calls } = await run(stuck, context(), { find: async () => ({ orderId: "900", filled: true, fillPrice: 3928.58 }) });
      expect(calls.placed).toHaveLength(0);
      expect(writes.finished[0]).toMatchObject({ status: "filled", brokerOrderId: "900" });
    });

    it("leaves it unconfirmed for the trader rather than sending again", async () => {
      const { writes, calls } = await run(stuck, context());
      expect(calls.looked).toBe(1);
      expect(calls.placed).toHaveLength(0);
      expect(writes.finished[0]).toMatchObject({ status: "unconfirmed" });
    });

    it("carries on normally when nothing had been sent yet", async () => {
      const { calls } = await run(job({ prior: "placing", attempts: 2 }), context());
      expect(calls.looked).toBe(0);
      expect(calls.placed).toHaveLength(1);
    });
  });

  describe("Retry on an unconfirmed order", () => {
    const retried = job({ prior: "queued", sentAt: new Date("2026-12-07T09:58:00Z") });

    it("records the order instead of sending when the broker had it after all", async () => {
      const { writes, calls } = await run(retried, context(), { find: async () => ({ orderId: "555", filled: false, fillPrice: null }) });
      expect(calls.placed).toHaveLength(0);
      expect(writes.finished[0]).toMatchObject({ status: "placed", brokerOrderId: "555" });
    });

    it("sends when the broker confirms it has none", async () => {
      const { calls } = await run(retried, context());
      expect(calls.looked).toBe(1);
      expect(calls.placed).toHaveLength(1);
    });

    it("stays unconfirmed when the broker can't be asked", async () => {
      const { writes, calls } = await run(retried, context(), {
        find: async () => {
          throw new Error("timeout");
        },
      });
      expect(calls.placed).toHaveLength(0);
      expect(writes.finished[0]).toMatchObject({ status: "unconfirmed" });
    });
  });

  it("sends nothing once another worker holds the lease", async () => {
    const { writes, calls } = await run(job(), context(), {}, { leaseLost: true });
    expect(calls.placed).toHaveLength(0);
    expect(writes.finished).toHaveLength(0);
  });

  it("fails an order whose account was deleted, without a retry", async () => {
    const { writes } = await run(job({ accountId: null }), context({ account: null }));
    expect(writes.finished[0]).toMatchObject({ status: "failed", retryable: false, code: { code: "ACCOUNT_REMOVED" } });
  });

  it("doesn't send an order queued more than 5 minutes ago", async () => {
    const { writes, calls } = await run(job({ queuedAt: new Date("2026-12-07T09:54:00Z") }), context());
    expect(calls.placed).toHaveLength(0);
    expect(writes.finished[0]).toMatchObject({ status: "failed", code: { code: "EXPIRED" } });
  });
});
