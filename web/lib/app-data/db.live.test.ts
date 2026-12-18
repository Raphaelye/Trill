import { afterAll, describe, expect, it, vi } from "vitest";

/**
 * The database code paths against the real Neon database, with a throwaway user that is deleted
 * afterwards (its audit rows go with it). Runs only on request:  DB_LIVE=1 npx vitest run db.live
 * Clerk and request headers are stood in for, since there is no signed-in browser here.
 */
const LIVE = process.env.DB_LIVE === "1";
if (LIVE) process.loadEnvFile(".env.local");

const TEST_USER = `user_trilltest_${Date.now()}`;

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: TEST_USER }),
  currentUser: async () => ({ primaryEmailAddress: { emailAddress: "trill-test@example.com" }, emailAddresses: [] }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }),
}));
const refreshed = vi.hoisted(() => ({ count: 0 }));
vi.mock("next/cache", () => ({ refresh: () => void refreshed.count++ }));
vi.mock("next/server", () => ({ connection: async () => {} }));
/** Nothing here may reach MetaApi: the account to remove doesn't exist there. */
const removed = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/metaapi/api", async (original) => ({
  ...(await original<typeof import("@/lib/metaapi/api")>()),
  removeAccount: async (id: string) => void removed.push(id),
}));

describe.runIf(LIVE)("database, live", { timeout: 60_000 }, () => {
  afterAll(async () => {
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    await db().delete(schema.users).where(eq(schema.users.id, TEST_USER));
    // Not tied to the user on purpose, so it doesn't go with the row above.
    await db().delete(schema.accountFingerprints).where(eq(schema.accountFingerprints.userId, TEST_USER));
  });

  it("creates the user row on the first visit, once", async () => {
    const { ensureUser } = await import("./users");
    const first = await ensureUser(TEST_USER);
    expect(first).toMatchObject({ id: TEST_USER, email: "trill-test@example.com", plan: "trial", trialStartedAt: null, executionPaused: false });
    const again = await ensureUser(TEST_USER);
    expect(again.createdAt).toEqual(first.createdAt);
  });

  it("saves Pause all execution and reads it back, with an audit entry each time", async () => {
    const { setExecutionPaused } = await import("./actions");
    const { getExecutionPaused } = await import("./queries");
    const { eq, asc } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");

    expect(await setExecutionPaused(true)).toEqual({ ok: true, value: true });
    expect(await getExecutionPaused()).toBe(true);
    expect(await setExecutionPaused(false)).toEqual({ ok: true, value: false });
    expect(await getExecutionPaused()).toBe(false);
    // Each save re-renders the browser's copy of the screens, so none shows a stale switch.
    expect(refreshed.count).toBe(2);

    const entries = await db()
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.userId, TEST_USER))
      .orderBy(asc(schema.auditLog.createdAt));
    expect(entries.map((e) => [e.action, e.before, e.after, e.ip])).toEqual([
      ["execution.pause", { executionPaused: false }, { executionPaused: true }, "203.0.113.7"],
      ["execution.resume", { executionPaused: true }, { executionPaused: false }, "203.0.113.7"],
    ]);
  });

  it("starts the free trial once, when an account first connects", async () => {
    const { startTrial, trialEnded } = await import("./trial");
    const { ensureUser } = await import("./users");
    const first = new Date("2026-12-01T10:00:00Z");
    await startTrial(TEST_USER, first);
    await startTrial(TEST_USER, new Date("2026-12-05T10:00:00Z"));
    const user = await ensureUser(TEST_USER);
    expect(user.trialStartedAt).toEqual(first);
    expect(trialEnded(user, new Date("2026-12-08T09:59:59Z"))).toBe(false);
    expect(trialEnded(user, new Date("2026-12-08T10:00:00Z"))).toBe(true);
  });

  it("gives each trading account one free trial, and each trial three accounts", async () => {
    const { rememberAccount, trialRefusal } = await import("./trial");
    const account = (n: number) => ({ login: `${TEST_USER}-${n}`, server: "Trill-Test" });
    expect(await trialRefusal(TEST_USER, account(1))).toBeNull();
    await rememberAccount(TEST_USER, account(1));
    // Its own trader may connect it again; anyone else may not, however the server is typed.
    expect(await trialRefusal(TEST_USER, account(1))).toBeNull();
    expect(await trialRefusal("someone_else", { ...account(1), server: " trill-TEST " })).toMatch(/already been used on Trill/);

    await rememberAccount(TEST_USER, account(2));
    expect(await trialRefusal(TEST_USER, account(3))).toBeNull();
    await rememberAccount(TEST_USER, account(3));
    expect(await trialRefusal(TEST_USER, account(4))).toMatch(/3 different accounts/);
    expect(await trialRefusal(TEST_USER, account(2))).toBeNull();
  });

  it("removes an ended trial's account after two weeks, and leaves a paying trader's", async () => {
    const { removeExpiredTrialAccount } = await import("./accountHosting");
    const { accountRows } = await import("./accounts");
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    const metaapiAccountId = `${TEST_USER}-meta`;
    await db()
      .insert(schema.tradingAccounts)
      .values({ userId: TEST_USER, metaapiAccountId, label: "Old trial", login: "1", server: "Trill-Test", platform: "mt5", status: "idle" });
    const [row] = await accountRows(TEST_USER);
    // The trial above started on 1 December at 10:00, so it ended on the 8th.
    const due = new Date("2026-12-22T10:00:00Z");
    const setPlan = (plan: "trial" | "pro") => db().update(schema.users).set({ plan }).where(eq(schema.users.id, TEST_USER));

    expect(await removeExpiredTrialAccount(row, new Date("2026-12-22T09:59:59Z"))).toBe(false);
    await setPlan("pro");
    expect(await removeExpiredTrialAccount(row, due)).toBe(false);
    expect(await accountRows(TEST_USER)).toHaveLength(1);
    expect(removed).toEqual([]);

    await setPlan("trial");
    expect(await removeExpiredTrialAccount(row, due)).toBe(true);
    expect(await accountRows(TEST_USER)).toHaveLength(0);
    expect(removed).toEqual([metaapiAccountId]);
    const entries = await db().select().from(schema.auditLog).where(eq(schema.auditLog.entityId, row.id));
    expect(entries).toMatchObject([{ action: "account.trial_expired", before: { label: "Old trial", login: "1" } }]);
  });

  it("removes an account that never connected two weeks after it was added", async () => {
    const { removeExpiredTrialAccount } = await import("./accountHosting");
    const { accountRows } = await import("./accounts");
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    await db().update(schema.users).set({ trialStartedAt: null }).where(eq(schema.users.id, TEST_USER));
    const metaapiAccountId = `${TEST_USER}-never`;
    await db().insert(schema.tradingAccounts).values({
      userId: TEST_USER, metaapiAccountId, label: "Never connected", login: "2", server: "Trill-Test", platform: "mt5",
      status: "offline", createdAt: new Date("2026-12-01T10:00:00Z"),
    });
    const [row] = await accountRows(TEST_USER);
    expect(await removeExpiredTrialAccount(row, new Date("2026-12-15T09:59:59Z"))).toBe(false);
    expect(await removeExpiredTrialAccount(row, new Date("2026-12-15T10:00:00Z"))).toBe(true);
    expect(await accountRows(TEST_USER)).toHaveLength(0);
    expect(removed.at(-1)).toBe(metaapiAccountId);
  });

  it("refuses a value that isn't true or false", async () => {
    const { setExecutionPaused } = await import("./actions");
    expect(await setExecutionPaused("yes" as unknown as boolean)).toMatchObject({ ok: false });
  });
});
