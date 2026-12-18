import { describe, expect, it } from "vitest";
import {
  CONNECT_TIMEOUT_MS,
  REASON,
  START_GRACE_MS,
  STOP_FIRST_MS,
  addStage,
  connectFailure,
  passwordFailure,
  refusedTrill,
  decideStatus,
  errorCode,
  serverSuggestions,
  type StatusInput,
} from "./status";

const NOW = new Date("2026-12-03T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

function input(over: Omit<Partial<StatusInput>, "current"> & { current?: Partial<StatusInput["current"]> }): StatusInput {
  return {
    state: "DEPLOYED",
    connectionStatus: "DISCONNECTED",
    now: NOW,
    ...over,
    current: { status: "connecting", deployedAt: ago(30_000), connectedAt: null, ...over.current },
  };
}

describe("decideStatus", () => {
  it("is connecting while a fresh deploy hasn't reached the broker", () => {
    expect(decideStatus(input({ state: "DEPLOYING" }))).toMatchObject({ status: "connecting", undeploy: false });
    expect(decideStatus(input({ connectionStatus: "DISCONNECTED_FROM_BROKER" }))).toMatchObject({ status: "connecting" });
  });

  it("goes online on the first connection after a deploy, and says so once", () => {
    const first = decideStatus(input({ connectionStatus: "CONNECTED" }));
    expect(first).toEqual({ status: "online", reason: null, justConnected: true, undeploy: false });

    const again = decideStatus(
      input({ connectionStatus: "CONNECTED", current: { status: "online", connectedAt: ago(10_000) } }),
    );
    expect(again.justConnected).toBe(false);
  });

  it("counts a connection from before the latest deploy as not yet connected", () => {
    const restarted = decideStatus(
      input({ connectionStatus: "CONNECTED", current: { deployedAt: ago(START_GRACE_MS), connectedAt: ago(3_600_000) } }),
    );
    expect(restarted.justConnected).toBe(true);
  });

  it("doesn't take the connection from before a restart for the new one", () => {
    const stale = decideStatus(
      input({ connectionStatus: "CONNECTED", current: { deployedAt: ago(START_GRACE_MS - 1000), connectedAt: ago(3_600_000) } }),
    );
    expect(stale).toMatchObject({ status: "connecting", justConnected: false, undeploy: false });
  });

  it("stops an account that never connects, so it neither bills nor keeps retrying the login", () => {
    const late = decideStatus(input({ current: { deployedAt: ago(CONNECT_TIMEOUT_MS + 1000) } }));
    expect(late).toEqual({ status: "offline", reason: REASON.notStarted, justConnected: false, undeploy: true });
  });

  it("blames the broker only when MetaApi's terminal ran and couldn't reach it", () => {
    const late = decideStatus(
      input({ connectionStatus: "DISCONNECTED_FROM_BROKER", current: { deployedAt: ago(CONNECT_TIMEOUT_MS + 1000) } }),
    );
    expect(late).toMatchObject({ status: "offline", reason: REASON.timedOut, undeploy: true });
  });

  it("keeps running an account that lost its broker after connecting: MetaApi retries", () => {
    const lost = decideStatus(
      input({
        connectionStatus: "DISCONNECTED_FROM_BROKER",
        current: { status: "online", deployedAt: ago(3_600_000), connectedAt: ago(3_000_000) },
      }),
    );
    expect(lost).toEqual({ status: "offline", reason: REASON.lostBroker, justConnected: false, undeploy: false });
  });

  it("keeps the status Trill gave a stopped account: idle to save cost, offline when it couldn't connect", () => {
    expect(decideStatus(input({ state: "UNDEPLOYING", current: { status: "idle" } })).status).toBe("idle");
    expect(decideStatus(input({ state: "UNDEPLOYED", current: { status: "idle" } })).status).toBe("idle");
    expect(decideStatus(input({ state: "UNDEPLOYED", current: { status: "offline" } })).status).toBe("offline");
    expect(decideStatus(input({ state: "UNDEPLOYED", current: { status: "auth_failed" } })).status).toBe("auth_failed");
  });

  it("reports an account MetaApi stopped by itself as offline, not idle", () => {
    // The first real connect (4 Dec): added, then stopped by MetaApi a minute later when its
    // balance ran out, before it ever reached the broker.
    const beforeConnecting = decideStatus(input({ state: "UNDEPLOYED", current: { deployedAt: ago(STOP_FIRST_MS + 1000) } }));
    expect(beforeConnecting).toEqual({ status: "offline", reason: REASON.stopped, justConnected: false, undeploy: false });

    const whileOnline = decideStatus(
      input({ state: "UNDEPLOYING", current: { status: "online", deployedAt: ago(3_600_000), connectedAt: ago(3_500_000) } }),
    );
    expect(whileOnline).toMatchObject({ status: "offline", reason: REASON.stopped });
  });

  it("waits a moment for MetaApi to catch up when Trill has just started the account", () => {
    // A restart stops it first, so "stopping" and "stopped" are both on the way.
    for (const state of ["UNDEPLOYING", "UNDEPLOYED"] as const) {
      const justStarted = decideStatus(input({ state, current: { deployedAt: ago(STOP_FIRST_MS - 1000) } }));
      expect(justStarted).toMatchObject({ status: "connecting", reason: null });
    }
  });

  it("keeps idle while MetaApi still reports the account running after Trill stopped it", () => {
    const lag = decideStatus(input({ state: "DEPLOYED", connectionStatus: "CONNECTED", current: { status: "idle" } }));
    expect(lag).toMatchObject({ status: "idle", justConnected: false, undeploy: false });
  });

  it("reports a failed deploy as offline", () => {
    expect(decideStatus(input({ state: "DEPLOY_FAILED" }))).toMatchObject({ status: "offline", reason: REASON.deployFailed });
  });
});

describe("MetaApi errors", () => {
  it("reads the code from a string or an object", () => {
    expect(errorCode({ details: "E_AUTH" })).toBe("E_AUTH");
    expect(errorCode({ details: { code: "E_SRV_NOT_FOUND" } })).toBe("E_SRV_NOT_FOUND");
    expect(errorCode({ message: "nope" })).toBeNull();
    expect(errorCode(null)).toBeNull();
  });

  it("collects suggested servers from either shape, without repeats", () => {
    const byBroker = { details: { code: "E_SRV_NOT_FOUND", serversByBrokers: { "IC Markets": ["ICMarketsSC-Demo", "ICMarketsSC-Live01"], Other: ["ICMarketsSC-Demo"] } } };
    expect(serverSuggestions(byBroker)).toEqual(["ICMarketsSC-Demo", "ICMarketsSC-Live01"]);
    expect(serverSuggestions({ details: { code: "E_SRV_NOT_FOUND", serversByBrokers: ["A-Demo", 3, "B-Live"] } })).toEqual(["A-Demo", "B-Live"]);
    expect(serverSuggestions({ details: "E_AUTH" })).toEqual([]);
  });

  it("puts a refused login under the password and never sends it again", () => {
    const f = connectFailure(400, { error: "ValidationError", details: "E_AUTH" }, null);
    expect(f).toMatchObject({ field: "password", permanent: true, suggestions: [] });
  });

  it("offers MetaApi's server names when the server isn't found", () => {
    const f = connectFailure(400, { details: { code: "E_SRV_NOT_FOUND", serversByBrokers: { X: ["X-Demo"] } } }, null);
    expect(f).toMatchObject({ field: "server", permanent: true, suggestions: ["X-Demo"] });
    expect(f.message).toMatch(/Did you mean/);
  });

  it("lets the trader retry what may pass later", () => {
    expect(connectFailure(400, { details: "E_SERVER_TIMEZONE" }, null).permanent).toBe(false);
    expect(connectFailure(429, null, 150)).toMatchObject({ permanent: false, message: "Too many attempts. Try again in 3 minutes." });
    expect(connectFailure(503, null, null).permanent).toBe(false);
  });

  it("tells reading the server's settings from checking the login while MetaApi works", () => {
    const detecting = { error: "AcceptedError", message: "Automatic broker settings detection is in progress, please retry in 60 seconds" };
    expect(addStage(detecting)).toBe("settings");
    expect(addStage({ error: "AcceptedError", message: "Connection validation is in progress" })).toBe("login");
    expect(addStage(null)).toBe("login");
  });

  it("treats 401, 402 and 403 as MetaApi refusing Trill, not the trader's account", () => {
    expect([401, 402, 403].every(refusedTrill)).toBe(true);
    expect([400, 404, 429, 500].some(refusedTrill)).toBe(false);
  });
});

describe("passwordFailure", () => {
  it("talks about the password alone, and marks it as not worth repeating", () => {
    const refused = passwordFailure(400, { details: "E_AUTH" }, null);
    expect(refused).toMatchObject({ field: "password", permanent: true });
    expect(refused.message).toMatch(/didn't accept this password/);
  });

  it("puts problems with other fields above the button, since only the password is there", () => {
    expect(passwordFailure(400, { details: { code: "E_SRV_NOT_FOUND" } }, null).field).toBeNull();
    expect(passwordFailure(202, null, null)).toMatchObject({ field: null, permanent: false, message: expect.stringMatching(/still checking/) });
  });
});
