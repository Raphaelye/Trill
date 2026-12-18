import { describe, expect, it } from "vitest";
import { shouldRun } from "@/lib/domain/hosting";
import { CONNECT_TIMEOUT_MS, REASON, type MetaApiState } from "@/lib/metaapi/status";
import { MAX_START_TRIES, RETRY_START_AFTER_MS, upkeepStep, type UpkeepInput } from "./upkeepStep";

const NOW = new Date("2026-12-16T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

function step(over: Partial<UpkeepInput>) {
  return upkeepStep({
    status: "online",
    statusReason: null,
    deployedAt: ago(3_600_000),
    startFailures: 0,
    state: "DEPLOYED",
    wanted: true,
    expired: false,
    busy: false,
    now: NOW,
    ...over,
  });
}

describe("upkeepStep", () => {
  it("stops an online account that has no reason to run, but never with an order on its way", () => {
    expect(step({ wanted: false })).toBe("stop");
    expect(step({ wanted: false, busy: true })).toBe("check");
    expect(step({ wanted: true })).toBe("check");
  });

  it("notices an online account that MetaApi stopped", () => {
    expect(step({ state: "UNDEPLOYED", wanted: false })).toBe("check");
    expect(step({ state: null })).toBe("check");
  });

  it("starts an idle account that should run, once MetaApi has finished stopping it", () => {
    expect(step({ status: "idle", state: "UNDEPLOYED" })).toBe("start");
    expect(step({ status: "idle", state: "UNDEPLOYING" })).toBe("none");
    expect(step({ status: "idle", state: "UNDEPLOYED", wanted: false })).toBe("none");
  });

  it("stops an idle account MetaApi still runs, so a lost request doesn't bill for ever", () => {
    expect(step({ status: "idle", state: "DEPLOYED", wanted: false })).toBe("stop");
  });

  it("follows a connecting account to its end with no page open, wanted or not", () => {
    for (const wanted of [true, false]) expect(step({ status: "connecting", wanted })).toBe("check");
  });

  it("retries a start that hung, after a pause and only a few times in a row", () => {
    const failed = { status: "offline", state: "UNDEPLOYED", statusReason: REASON.notStarted, startFailures: 1 } as const;
    const longAgo = ago(CONNECT_TIMEOUT_MS + RETRY_START_AFTER_MS);
    expect(step({ ...failed, deployedAt: longAgo })).toBe("start");
    expect(step({ ...failed, deployedAt: ago(CONNECT_TIMEOUT_MS + RETRY_START_AFTER_MS - 1000) })).toBe("none");
    expect(step({ ...failed, deployedAt: longAgo, startFailures: MAX_START_TRIES })).toBe("none");
    expect(step({ ...failed, deployedAt: longAgo, wanted: false })).toBe("none");
  });

  it("leaves every other kind of offline to the trader", () => {
    const longAgo = ago(24 * 3_600_000);
    for (const statusReason of [REASON.timedOut, REASON.stopped, REASON.deployFailed, REASON.gone]) {
      expect(step({ status: "offline", state: "UNDEPLOYED", statusReason, deployedAt: longAgo })).toBe("none");
    }
  });

  it("stops waiting for a lost broker when the trader is away", () => {
    const lost = { status: "offline", statusReason: REASON.lostBroker } as const;
    expect(step({ ...lost, wanted: false })).toBe("stop");
    expect(step({ ...lost, wanted: true })).toBe("check");
  });

  it("removes an expired trial's account whatever state it is in, but not with an order on its way", () => {
    for (const status of ["online", "idle", "connecting", "offline", "auth_failed"] as const) {
      expect(step({ status, wanted: false, expired: true })).toBe("remove");
    }
    // Already gone from MetaApi: what's left is Trill's own record.
    expect(step({ status: "offline", state: null, wanted: false, expired: true })).toBe("remove");
    expect(step({ wanted: false, expired: true, busy: true })).toBe("check");
  });

  it("never keeps an account running whose password the broker refuses", () => {
    expect(step({ status: "auth_failed" })).toBe("stop");
    expect(step({ status: "auth_failed", state: "UNDEPLOYED" })).toBe("none");
  });
});

describe("a fortnight on a trading-week plan", () => {
  /** Runs the 5-minute check from Monday 7 December 2026, with Trill used at the given times. */
  function fortnight(usedAt: (day: Date) => boolean) {
    const events: string[] = [];
    let status: "online" | "idle" = "idle";
    let lastActiveAt = new Date("2026-12-07T08:00:00Z");
    for (let t = Date.parse("2026-12-07T08:00:00Z"); t < Date.parse("2026-12-21T08:00:00Z"); t += 5 * 60_000) {
      const now = new Date(t);
      if (usedAt(now)) lastActiveAt = now;
      const wanted = shouldRun({ connection: "trading-week", enabled: true, trialEnded: false, keepDeployedUntil: null, lastActiveAt, now });
      const state: MetaApiState = status === "online" ? "DEPLOYED" : "UNDEPLOYED";
      const next = step({ status, state, wanted, now });
      if (next !== "start" && next !== "stop") continue;
      status = next === "start" ? "online" : "idle";
      events.push(`${next} ${now.toISOString().slice(0, 16)}`);
    }
    return events;
  }

  it("is one start and one stop a week for someone who trades every weekday", () => {
    const weekdaysAtNine = (now: Date) => now.getUTCHours() === 9 && now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
    expect(fortnight(weekdaysAtNine)).toEqual([
      "start 2026-12-07T08:00",
      "stop 2026-12-11T22:00",
      "start 2026-12-13T21:00",
      "stop 2026-12-18T22:00",
      "start 2026-12-20T21:00",
    ]);
  });

  it("stops for good once the trader stops coming", () => {
    expect(fortnight(() => false)).toEqual(["start 2026-12-07T08:00", "stop 2026-12-10T08:00"]);
  });
});
