import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Broker, FoundOrder } from "./broker";

/**
 * Execute → queue → broker → results, against the real Neon database, with a throwaway user and
 * accounts deleted afterwards. The broker is a scripted stand-in defined here, so no order reaches
 * MetaApi; lib/execution/metaapi.live.test.ts checks the real connection, read-only. Runs only on
 * request:
 *   DB_LIVE=1 npx vitest run execution.live
 *
 * It drains the whole queue, so it would also work through other queued orders in the same
 * database (with this stand-in): run it on a development database, never on one where real
 * orders wait.
 */
const LIVE = process.env.DB_LIVE === "1";
if (LIVE) process.loadEnvFile(".env.local");

/** A broker for this test only: always connected, gold at the sample quote, every order accepted. */
const scripted = vi.hoisted(() => {
  const orders = new Map<string, FoundOrder>();
  let next = 1;
  const broker: Broker = {
    name: "test",
    accountState: async (account) => ({
      connected: true,
      tradeAllowed: true,
      investor: false,
      balance: account.balance ?? 0,
      freeMargin: account.freeMargin ?? 0,
      currency: account.currency ?? "USD",
      openTrades: 0,
      dailyLossPct: 0,
    }),
    market: async (_account, symbol) =>
      symbol === "XAUUSD"
        ? {
            spec: { symbol, digits: 2, tickSize: 0.01, tickValue: 1, volumeMin: 0.01, volumeStep: 0.01, volumeMax: 100, stopsLevel: 0 },
            quote: { bid: 3921.4, ask: 3921.6 },
            tradable: true,
            driftPoints: 100,
          }
        : null,
    placeOrder: async (_account, order) => {
      const found = { orderId: `TEST-${next++}`, filled: false, fillPrice: null };
      orders.set(order.clientId, found);
      return { kind: "placed", orderId: found.orderId };
    },
    findOrder: async (_account, clientId) => orders.get(clientId) ?? null,
  };
  return { broker };
});
vi.mock("./brokers", () => ({ getBroker: () => scripted.broker, hasBroker: () => true }));

const TEST_USER = `user_trilltest_exec_${Date.now()}`;

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: TEST_USER }),
  currentUser: async () => ({ primaryEmailAddress: { emailAddress: "trill-test@example.com" }, emailAddresses: [] }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
// The per-minute limit has its own test (lib/rate-limit.test.ts); here it would trip partway through.
vi.mock("@/lib/rate-limit", () => ({ takeToken: () => true }));
const deferred = vi.hoisted(() => ({ callbacks: [] as (() => unknown)[] }));
vi.mock("next/server", () => ({
  connection: async () => {},
  // Kept rather than run, so each test decides when the queue runs.
  after: (callback: () => unknown) => void deferred.callbacks.push(callback),
}));

const LEVELS = { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22 };
let onlineId = "";
let offlineId = "";

function confirmation(accountIds: string[]) {
  return {
    idempotencyKey: crypto.randomUUID(),
    direction: "short",
    symbol: "XAUUSD",
    levels: LEVELS,
    orderChoice: "pending",
    accountIds,
    timeframe: "2H",
    read: { symbol: "XAUUSD", entry: 3928.58, stopLoss: 3947.56, takeProfit: 3786.22 },
    rawParse: { symbol: "XAUUSD" },
  };
}

async function executionsOf(signalId: string) {
  const { eq, asc } = await import("drizzle-orm");
  const { db, schema } = await import("@/lib/db");
  return db()
    .select()
    .from(schema.executions)
    .where(eq(schema.executions.signalId, signalId))
    .orderBy(asc(schema.executions.accountLabel));
}

describe.runIf(LIVE)("execution, live", { timeout: 90_000 }, () => {
  beforeAll(async () => {
    const { db, schema } = await import("@/lib/db");
    const { ensureUser } = await import("@/lib/app-data/users");
    await ensureUser(TEST_USER);
    const common = {
      userId: TEST_USER,
      server: "Trill-Test",
      platform: "mt5" as const,
      currency: "USD",
      symbolMap: { XAUUSD: "XAUUSD" },
    };
    const [online, offline] = await db()
      .insert(schema.tradingAccounts)
      .values([
        {
          ...common,
          label: "A Online",
          login: "9000001",
          status: "online",
          metaapiAccountId: `${TEST_USER}-mapi`,
          region: "test",
          balance: 100_000,
          freeMargin: 100_000,
          riskPct: 0.5,
        },
        { ...common, label: "B Offline", login: "9000002", status: "offline", balance: 5_000 },
      ])
      .returning({ id: schema.tradingAccounts.id });
    onlineId = online.id;
    offlineId = offline.id;
  });

  afterAll(async () => {
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    await db().delete(schema.users).where(eq(schema.users.id, TEST_USER));
  });

  let signalId = "";

  it("saves the signal with one queued order per ready account and a skip for the rest", async () => {
    const { executeSignal } = await import("@/lib/app-data/signalActions");
    const input = confirmation([onlineId, offlineId]);
    const result = await executeSignal(input);
    expect(result).toMatchObject({ ok: true });
    signalId = result.ok ? result.value.signalId : "";
    expect(deferred.callbacks).toHaveLength(1);

    const rows = await executionsOf(signalId);
    expect(rows.map((r) => [r.accountLabel, r.status, r.code, r.orderType, r.lotSize])).toEqual([
      ["A Online", "queued", null, "sell_limit", 0.26],
      ["B Offline", "skipped", "ACCOUNT_OFFLINE", "sell_limit", 0],
    ]);

    // The same confirmation again (a lost answer, a double click) is the same signal.
    expect(await executeSignal(input)).toEqual({ ok: true, value: { signalId } });
  });

  it("places the queued order through the queue and completes the signal", async () => {
    const { drainQueue } = await import("./runner");
    await drainQueue();
    const [placed, skipped] = await executionsOf(signalId);
    expect(placed).toMatchObject({ status: "placed", brokerSymbol: "XAUUSD", lotSize: 0.26, leaseId: null, attempts: 1 });
    expect(placed.brokerOrderId).toMatch(/^TEST-\d+$/);
    expect(placed.sentAt).not.toBeNull();
    expect(skipped.status).toBe("skipped");

    const { getSignal } = await import("@/lib/app-data/queries");
    const found = await getSignal(signalId);
    expect(found).toMatchObject({ live: true, view: { signal: { status: "completed", wasEdited: true } } });
    expect(found?.view.readLevels).toEqual({ ...LEVELS, takeProfit: 3786.22 });

    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.entityId, signalId));
    expect(audit.map((a) => a.action)).toEqual(["signal.confirm"]);
  });

  it("refuses to retry an order that went through", async () => {
    const { retryExecution } = await import("@/lib/app-data/signalActions");
    const [placed] = await executionsOf(signalId);
    expect(await retryExecution(placed.id)).toEqual({ ok: false, message: "This order can't be retried." });
  });

  it("retries an unconfirmed order by finding it at the broker, not by sending a second", async () => {
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    const [placed] = await executionsOf(signalId);
    // As if the broker's answer had been lost: the order exists, but Trill didn't hear back.
    await db()
      .update(schema.executions)
      .set({ status: "unconfirmed", brokerOrderId: null, retryable: true, code: "TIMEOUT", codeKind: "error" })
      .where(eq(schema.executions.id, placed.id));

    const { retryExecution } = await import("@/lib/app-data/signalActions");
    expect(await retryExecution(placed.id)).toEqual({ ok: true, value: null });
    const { drainQueue } = await import("./runner");
    await drainQueue();

    const [again] = await executionsOf(signalId);
    expect(again).toMatchObject({ status: "placed", brokerOrderId: placed.brokerOrderId, code: null });
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.entityId, placed.id));
    expect(audit.map((a) => a.action)).toEqual(["execution.retry"]);
  });

  it("never hands the same job to two workers", async () => {
    const { executeSignal } = await import("@/lib/app-data/signalActions");
    const result = await executeSignal(confirmation([onlineId]));
    const id = result.ok ? result.value.signalId : "";
    const { claimJobs, dbJobStore } = await import("./store");
    const [first, second] = await Promise.all([claimJobs(10), claimJobs(10)]);
    const mine = [...first, ...second].filter((job) => job.signalId === id);
    expect(mine).toHaveLength(1);

    // Paused after it was queued: the worker skips it rather than sending it later.
    const { setExecutionPaused } = await import("@/lib/app-data/actions");
    await setExecutionPaused(true);
    const { processJob } = await import("./process");
    await processJob(mine[0], { store: dbJobStore, broker: scripted.broker });
    const [row] = await executionsOf(id);
    expect(row).toMatchObject({ status: "skipped", code: "EXECUTION_PAUSED", leaseId: null });
    expect(await executeSignal(confirmation([onlineId]))).toEqual({ ok: false, message: "Execution is paused. Resume it to execute." });
    await setExecutionPaused(false);
  });

  it("refuses another trader's account", async () => {
    const { executeSignal } = await import("@/lib/app-data/signalActions");
    expect(await executeSignal(confirmation([crypto.randomUUID()]))).toEqual({
      ok: false,
      message: "Something in this signal didn't look right. Check it and try again.",
    });
  });

  it("refuses a signal past the trial's allowance of 20", async () => {
    const { count, eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    const [sent] = await db().select({ value: count() }).from(schema.signals).where(eq(schema.signals.userId, TEST_USER));
    // The rest directly, so the allowance is used up.
    const more = Array.from({ length: 20 - sent.value }, () => ({
      userId: TEST_USER,
      direction: "long" as const,
      symbol: "EURUSD",
      entry: 1.0842,
      stopLoss: 1.0819,
      takeProfit: 1.08995,
      priceDigits: 5,
      idempotencyKey: crypto.randomUUID(),
      status: "completed" as const,
    }));
    await db().insert(schema.signals).values(more);
    const { executeSignal } = await import("@/lib/app-data/signalActions");
    expect(await executeSignal(confirmation([onlineId]))).toEqual({
      ok: false,
      message: "You've used all 20 signals in your free trial. Choose a plan to send more.",
    });
  });

  it("refuses every signal once the trial has ended", async () => {
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    await db()
      .update(schema.users)
      .set({ trialStartedAt: new Date(Date.now() - 8 * 86_400_000) })
      .where(eq(schema.users.id, TEST_USER));
    const { executeSignal } = await import("@/lib/app-data/signalActions");
    expect(await executeSignal(confirmation([onlineId]))).toEqual({
      ok: false,
      message: "Your free trial has ended. Choose a plan to keep using Trill.",
    });
  });
});
