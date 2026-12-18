import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Reconnecting an account with a new password, against a stand-in database and MetaApi: what is
 * sent, in which order, and what is left alone when it goes wrong. Nothing here reaches either.
 */

const { done, state } = vi.hoisted(() => ({
  done: [] as unknown[],
  state: { row: null as unknown, user: {} as unknown, busy: false, tokens: true, starts: true, audits: [] as unknown[] },
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: "trader" }) }));
vi.mock("@/lib/db", async () => ({
  schema: await vi.importActual("@/lib/db/schema"),
  hasDatabase: () => true,
  db: () => ({ insert: () => ({ values: async (entry: unknown) => void state.audits.push(entry) }) }),
}));
vi.mock("./users", () => ({ ensureUser: async () => state.user }));
vi.mock("./requestInfo", () => ({ clientIp: async () => null }));
vi.mock("./showChange", () => ({ showChange: () => void done.push("refresh") }));
vi.mock("./accountUpkeep", () => ({ nudgeUpkeep: () => {} }));
vi.mock("@/lib/rate-limit", () => ({ takeToken: () => state.tokens }));
vi.mock("./accounts", () => ({
  accountRows: async () => [],
  ownedAccountRow: async () => state.row,
  hasOrderOnItsWay: async () => state.busy,
}));
vi.mock("./accountHosting", async (original) => ({
  ...(await original<typeof import("./accountHosting")>()),
  saveStatus: vi.fn(async (_row: unknown, update: unknown) => (done.push(update), true)),
  saveStartRefusal: vi.fn(async () => (done.push("refused"), "auth")),
  startAccount: vi.fn(async (row: { metaapiAccountId: string }, _now: Date, _extra: unknown, command: (id: string) => Promise<void>) => {
    if (!state.starts) return false;
    await command(row.metaapiAccountId);
    return true;
  }),
}));
vi.mock("@/lib/metaapi/api", async (original) => ({
  ...(await original<typeof import("@/lib/metaapi/api")>()),
  hasMetaApi: () => true,
  readAccount: vi.fn(),
  updatePassword: vi.fn(async (_id: string, account: { password: string }) => void done.push(`password ${account.password}`)),
  deployAccount: vi.fn(async () => void done.push("deploy")),
  redeployAccount: vi.fn(async () => void done.push("redeploy")),
}));

import { MetaApiError, readAccount, redeployAccount, updatePassword } from "@/lib/metaapi/api";
import { REASON } from "@/lib/metaapi/status";
import { reconnectAccount } from "./accountActions";

const PASSWORD = " s3cret ";
const RUNNING = { state: "DEPLOYED", connectionStatus: "DISCONNECTED_FROM_BROKER", region: "london" } as const;
const row = (over = {}) => ({
  id: "0a1b2c3d-0000-4000-8000-000000000000",
  userId: "trader",
  metaapiAccountId: "meta",
  label: "FTMO",
  login: "1",
  server: "FTMO-Demo",
  platform: "mt5",
  status: "auth_failed",
  statusReason: null,
  ...over,
});
const refusal = (status: number, details?: string) => new MetaApiError(status, { details, message: "no" }, null);

let printed = "";
beforeEach(() => {
  done.length = 0;
  Object.assign(state, { row: row(), user: { plan: "pro", trialStartedAt: null }, busy: false, tokens: true, starts: true, audits: [] });
  vi.mocked(readAccount).mockResolvedValue(RUNNING);
  printed = "";
  for (const method of ["info", "error"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => void (printed += JSON.stringify(args)));
  }
});

describe("reconnectAccount", () => {
  it("gives MetaApi the password exactly as typed, then restarts a running account", async () => {
    await expect(reconnectAccount("id", PASSWORD)).resolves.toEqual({ ok: true });
    expect(done).toEqual([`password ${PASSWORD}`, "redeploy", "refresh"]);
    expect(updatePassword).toHaveBeenLastCalledWith("meta", { name: "FTMO · 0a1b2c3d", server: "FTMO-Demo", password: PASSWORD });
  });

  it("starts a stopped account", async () => {
    vi.mocked(readAccount).mockResolvedValue({ ...RUNNING, state: "UNDEPLOYED" });
    await reconnectAccount("id", PASSWORD);
    expect(done).toEqual([`password ${PASSWORD}`, "deploy", "refresh"]);
  });

  it("keeps the password out of the logs, the audit trail and the answer, however it ends", async () => {
    const answers = [await reconnectAccount("id", PASSWORD)];
    for (const error of [refusal(400, "E_AUTH"), refusal(503), new TypeError("fetch failed")]) {
      vi.mocked(updatePassword).mockRejectedValueOnce(error);
      answers.push(await reconnectAccount("id", PASSWORD));
    }
    expect(state.audits).toHaveLength(1);
    expect(printed).toContain("account_reconnected");
    expect(printed + JSON.stringify([state.audits, answers])).not.toContain("s3cret");
  });

  it("changes nothing when the broker refuses the password, and says not to repeat it", async () => {
    vi.mocked(updatePassword).mockRejectedValueOnce(refusal(400, "E_AUTH"));
    await expect(reconnectAccount("id", PASSWORD)).resolves.toMatchObject({ ok: false, field: "password", permanent: true });
    expect(done).toEqual([]);
  });

  it("records a password that is only refused once the account starts", async () => {
    vi.mocked(redeployAccount).mockRejectedValueOnce(refusal(400, "E_AUTH"));
    await expect(reconnectAccount("id", PASSWORD)).resolves.toMatchObject({ ok: false, field: "password", permanent: true });
    expect(done).toEqual([`password ${PASSWORD}`, "refused", "refresh"]);
  });

  it("says what did happen when MetaApi stops answering halfway", async () => {
    vi.mocked(updatePassword).mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(reconnectAccount("id", PASSWORD)).resolves.toMatchObject({ ok: false, message: expect.stringMatching(/couldn't reach MetaApi/) });
    vi.mocked(redeployAccount).mockRejectedValueOnce(refusal(503));
    await expect(reconnectAccount("id", PASSWORD)).resolves.toMatchObject({ ok: false, message: expect.stringMatching(/has the new password, but/) });
  });

  it("doesn't restart an account while an order is on its way to it", async () => {
    state.busy = true;
    state.row = row({ status: "online" });
    await expect(reconnectAccount("id", PASSWORD)).resolves.toMatchObject({ ok: false, message: expect.stringMatching(/order is on its way/) });
    expect(done).toEqual([]);
    // One that can't be reached isn't getting the order anyway; the password is what it needs.
    state.row = row();
    await expect(reconnectAccount("id", PASSWORD)).resolves.toEqual({ ok: true });
  });

  it("never reaches MetaApi without an account there, a live trial, a password or an attempt left", async () => {
    const cases: [() => void, unknown, RegExp][] = [
      [() => (state.row = null), PASSWORD, /gone/],
      [() => (state.row = row({ metaapiAccountId: null })), PASSWORD, /doesn't have this account/],
      [() => (state.row = row({ status: "offline", statusReason: REASON.gone })), PASSWORD, /doesn't have this account/],
      [() => (state.user = { plan: "trial", trialStartedAt: new Date("2026-01-01") }), PASSWORD, /trial has ended/],
      [() => (state.tokens = false), PASSWORD, /Too many attempts/],
      [() => {}, "", /Enter the master password/],
      [() => {}, { sneaky: true }, /Enter the master password/],
    ];
    vi.mocked(readAccount).mockClear();
    for (const [arrange, password, message] of cases) {
      Object.assign(state, { row: row(), user: { plan: "pro", trialStartedAt: null }, tokens: true });
      arrange();
      await expect(reconnectAccount("id", password)).resolves.toMatchObject({ ok: false, message: expect.stringMatching(message) });
    }
    expect(readAccount).not.toHaveBeenCalled();
    expect(done).toEqual([]);
  });

  it("says so when MetaApi no longer has the account", async () => {
    vi.mocked(readAccount).mockResolvedValue(null);
    await expect(reconnectAccount("id", PASSWORD)).resolves.toMatchObject({ ok: false, message: REASON.gone });
    expect(done).toEqual([{ status: "offline", statusReason: REASON.gone }, "refresh"]);
  });
});
