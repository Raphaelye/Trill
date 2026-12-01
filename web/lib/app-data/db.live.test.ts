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

describe.runIf(LIVE)("database, live", { timeout: 60_000 }, () => {
  afterAll(async () => {
    const { eq } = await import("drizzle-orm");
    const { db, schema } = await import("@/lib/db");
    await db().delete(schema.users).where(eq(schema.users.id, TEST_USER));
  });

  it("creates the user row on the first visit, once", async () => {
    const { ensureUser } = await import("./users");
    const first = await ensureUser(TEST_USER);
    expect(first).toMatchObject({ id: TEST_USER, email: "trill-test@example.com", plan: "free", executionPaused: false });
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

  it("refuses a value that isn't true or false", async () => {
    const { setExecutionPaused } = await import("./actions");
    expect(await setExecutionPaused("yes" as unknown as boolean)).toMatchObject({ ok: false });
  });
});
