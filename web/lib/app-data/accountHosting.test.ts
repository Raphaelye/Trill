import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Starting, settling and stopping accounts against a stand-in database and MetaApi: what is saved,
 * what MetaApi is told, and in which order. Nothing here reaches either.
 */

const { done, state } = vi.hoisted(() => ({
  /** What happened, in order: saves as their values, MetaApi commands as words. */
  done: [] as unknown[],
  state: { saves: true, rows: [] as unknown[], latest: null as unknown },
}));

vi.mock("@/lib/db", async () => ({
  schema: await vi.importActual("@/lib/db/schema"),
  db: () => ({
    update: () => ({
      set: (values: unknown) => ({
        where: () => ({
          returning: async () => {
            if (!state.saves) return [];
            done.push(values);
            return [{ id: "row" }];
          },
        }),
      }),
    }),
    select: () => ({
      from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => (state.latest ? [state.latest] : []) }) }) }),
    }),
    delete: () => ({ where: () => "delete row" }),
    insert: () => ({ values: ({ action }: { action: string }) => action }),
    batch: async (queries: unknown[]) => void done.push(...queries),
  }),
}));
vi.mock("./trial", async (original) => ({
  ...(await original<typeof import("./trial")>()),
  startTrial: vi.fn(async () => void done.push("trial")),
}));
vi.mock("./accounts", () => ({ accountRows: async () => state.rows }));
vi.mock("@/lib/metaapi/api", async (original) => ({
  ...(await original<typeof import("@/lib/metaapi/api")>()),
  deployAccount: vi.fn(async () => void done.push("deploy")),
  undeployAccount: vi.fn(async () => void done.push("undeploy")),
  removeAccount: vi.fn(async (id: string) => void done.push(`remove ${id}`)),
}));
vi.mock("@/lib/metaapi/trading", () => ({
  readAccountInformation: vi.fn(),
  readSymbols: vi.fn(async () => ["XAUUSDm"]),
}));

import { MetaApiError, deployAccount, removeAccount, undeployAccount } from "@/lib/metaapi/api";
import { CONNECT_TIMEOUT_MS, REASON } from "@/lib/metaapi/status";
import { readAccountInformation } from "@/lib/metaapi/trading";
import { removeExpiredTrialAccount, settleAccount, startAccount, startDueAccounts, stopAccount } from "./accountHosting";
import type { AccountRow } from "./accounts";
import type { UserRow } from "./users";

const NOW = new Date("2026-12-16T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const FIGURES = { broker: "Exness", currency: "USD", balance: 1000, equity: 1000, freeMargin: 1000, isDemo: true, tradeAllowed: true, investor: false };
const CONNECTED = { state: "DEPLOYED", connectionStatus: "CONNECTED", region: "london" } as const;
const WAITING = { ...CONNECTED, connectionStatus: "DISCONNECTED" } as const;

const row = (over: Partial<AccountRow> = {}) =>
  ({
    id: "row",
    metaapiAccountId: "meta",
    status: "connecting",
    statusReason: null,
    deployedAt: ago(60_000),
    connectedAt: null,
    keepDeployedUntil: null,
    startFailures: 0,
    enabled: true,
    region: "london",
    ...over,
  }) as AccountRow;

beforeEach(() => {
  done.length = 0;
  state.saves = true;
  state.rows = [];
  state.latest = null;
  vi.mocked(readAccountInformation).mockResolvedValue(FIGURES);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("startAccount", () => {
  it("records the start before paying for it", async () => {
    await expect(startAccount(row({ status: "idle" }), NOW)).resolves.toBe(true);
    expect(done).toEqual([{ status: "connecting", statusReason: null, deployedAt: NOW }, "deploy"]);
  });

  it("doesn't start an account someone else just started", async () => {
    state.saves = false;
    await expect(startAccount(row({ status: "idle" }), NOW)).resolves.toBe(false);
    expect(done).toEqual([]);
  });

  it("puts the record back when MetaApi refuses", async () => {
    vi.mocked(deployAccount).mockRejectedValueOnce(new MetaApiError(402, null, null));
    const before = row({ status: "idle", deployedAt: ago(9_000_000) });
    await expect(startAccount(before, NOW)).rejects.toThrow("MetaApi 402");
    expect(done.at(-1)).toMatchObject({ status: "idle", deployedAt: before.deployedAt });
  });
});

describe("settleAccount", () => {
  it("keeps an account running once it connects, when its plan has it running now", async () => {
    await expect(settleAccount(row({ startFailures: 2 }), CONNECTED, true, NOW)).resolves.toEqual({ status: "online", changed: true });
    // The trial starts first, so a crash in between can't leave an account online without one.
    expect(done).toEqual([
      "trial",
      expect.objectContaining({ status: "online", balance: 1000, connectedAt: NOW, startFailures: 0, brokerSymbols: ["XAUUSDm"] }),
    ]);
  });

  it("stops it again when it was started only to see that it works", async () => {
    await expect(settleAccount(row(), CONNECTED, false, NOW)).resolves.toEqual({ status: "idle", changed: true });
    expect(done).toEqual(["trial", expect.objectContaining({ status: "idle", connectedAt: NOW }), "undeploy"]);
  });

  it("doesn't stop it when a signal asked for it in the meantime", async () => {
    state.saves = false;
    await expect(settleAccount(row(), CONNECTED, false, NOW)).resolves.toEqual({ status: "connecting", changed: false });
    expect(done).toEqual(["trial"]);
  });

  it("stops a start that hung, and counts it", async () => {
    const hung = row({ deployedAt: ago(CONNECT_TIMEOUT_MS + 1000), startFailures: 1 });
    await expect(settleAccount(hung, WAITING, true, NOW)).resolves.toEqual({ status: "offline", changed: true });
    expect(done).toEqual([{ status: "offline", statusReason: REASON.notStarted, startFailures: 2 }, "undeploy"]);
  });

  it("waits for the figures of a connected account, but not for ever", async () => {
    vi.mocked(readAccountInformation).mockResolvedValue(null);
    await expect(settleAccount(row(), CONNECTED, true, NOW)).resolves.toEqual({ status: "connecting", changed: false });
    expect(done).toEqual([]);

    const late = row({ deployedAt: ago(CONNECT_TIMEOUT_MS + 1000) });
    await expect(settleAccount(late, CONNECTED, true, NOW)).resolves.toMatchObject({ status: "offline" });
    expect(done.at(-1)).toBe("undeploy");
  });

  it("keeps the reason an account is offline when nothing changed", async () => {
    const offline = row({ status: "offline", statusReason: REASON.stopped });
    await settleAccount(offline, { ...WAITING, state: "UNDEPLOYED" }, true, NOW);
    expect(done).toEqual([{ status: "offline", statusReason: REASON.stopped }]);
  });

  it("says so when MetaApi no longer has the account", async () => {
    await expect(settleAccount(row({ status: "online" }), null, true, NOW)).resolves.toEqual({ status: "offline", changed: true });
    expect(done).toEqual([{ status: "offline", statusReason: REASON.gone }]);
  });
});

describe("stopAccount", () => {
  it("records it first, so a stop MetaApi never heard is seen and repeated", async () => {
    vi.mocked(undeployAccount).mockRejectedValueOnce(new Error("timeout"));
    await expect(stopAccount(row({ status: "online" }))).resolves.toBe(true);
    expect(done).toEqual([{ status: "idle", statusReason: null, keepDeployedUntil: null }]);
  });

  it("leaves an account alone that a signal just asked for", async () => {
    state.saves = false;
    await expect(stopAccount(row({ status: "online" }))).resolves.toBe(false);
    expect(done).toEqual([]);
  });

  it("keeps a refused account's status", async () => {
    await stopAccount(row({ status: "auth_failed" }));
    expect(done).toEqual([{ keepDeployedUntil: null }, "undeploy"]);
  });
});

describe("startDueAccounts", () => {
  const trader = (plan: UserRow["plan"]) => ({ id: "user", plan, lastActiveAt: NOW }) as UserRow;

  it("starts what was stopped while the trader was away", async () => {
    state.rows = [row({ status: "idle" }), row({ status: "idle", enabled: false }), row({ status: "online" }), row({ status: "offline" })];
    await expect(startDueAccounts(trader("pro"), NOW)).resolves.toBe(1);
    expect(done.filter((d) => d === "deploy")).toHaveLength(1);
  });

  it("starts nothing once the free trial has ended, or at the weekend", async () => {
    state.rows = [row({ status: "idle" })];
    await expect(startDueAccounts({ ...trader("trial"), trialStartedAt: ago(8 * 86_400_000) }, NOW)).resolves.toBe(0);
    await expect(startDueAccounts(trader("pro"), new Date("2026-12-19T12:00:00Z"))).resolves.toBe(0);
    expect(done).toEqual([]);
  });
});

describe("removeExpiredTrialAccount", () => {
  const DAY = 24 * 3_600_000;
  const idle = row({ status: "idle" });
  const REMOVED = ["remove meta", "delete row", "account.trial_expired"];
  /** The trader and the account as the database has them when it is about to be removed. */
  const latest = (user: Partial<UserRow>, account: Partial<AccountRow> = {}) =>
    void (state.latest = {
      user: { plan: "trial", trialStartedAt: null, ...user },
      account: { status: "idle", createdAt: ago(60 * DAY), connectedAt: ago(60 * DAY), ...account },
    });
  const removes = (account = idle) => removeExpiredTrialAccount(account, NOW);

  it("removes it from MetaApi first, then from Trill, two weeks after the trial ended", async () => {
    latest({ trialStartedAt: ago(21 * DAY) });
    await expect(removes()).resolves.toBe(true);
    expect(done).toEqual(REMOVED);
  });

  it("keeps it until then", async () => {
    latest({ trialStartedAt: ago(21 * DAY - 1000) });
    await expect(removes()).resolves.toBe(false);
    expect(done).toEqual([]);
  });

  it("removes an account that never connected, two weeks after it was added", async () => {
    latest({}, { status: "offline", connectedAt: null, createdAt: ago(14 * DAY - 1000) });
    await expect(removes()).resolves.toBe(false);
    latest({}, { status: "offline", connectedAt: null, createdAt: ago(14 * DAY) });
    await expect(removes()).resolves.toBe(true);
    expect(done).toEqual(REMOVED);
  });

  it("lets a start that is under way finish before giving up on it", async () => {
    latest({}, { status: "connecting", connectedAt: null });
    await expect(removes()).resolves.toBe(false);
    expect(done).toEqual([]);
  });

  it("keeps it for a trader who has just paid or connected, whatever the check read a moment before", async () => {
    latest({ plan: "pro", trialStartedAt: ago(60 * DAY) });
    await expect(removes()).resolves.toBe(false);
    latest({ plan: "pro" }, { status: "offline", connectedAt: null });
    await expect(removes()).resolves.toBe(false);
    latest({ trialStartedAt: ago(1000) }, { status: "online", connectedAt: ago(1000) });
    await expect(removes()).resolves.toBe(false);
    state.latest = null;
    await expect(removes()).resolves.toBe(false);
    expect(done).toEqual([]);
  });

  it("keeps Trill's record when MetaApi doesn't answer, so the next check tries again", async () => {
    latest({ trialStartedAt: ago(30 * DAY) });
    vi.mocked(removeAccount).mockRejectedValueOnce(new MetaApiError(503, null, null));
    await expect(removes()).rejects.toThrow("MetaApi 503");
    expect(done).toEqual([]);
  });
});
