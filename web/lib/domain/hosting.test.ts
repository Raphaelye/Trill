import { describe, expect, it } from "vitest";
import { lastWeekend, marketsOpen, openMsBetween, shouldRun, type HostingInput } from "./hosting";

const at = (iso: string) => new Date(iso);
const HOUR = 3_600_000;

/** Wednesday 16 December 2026, markets open. New York is UTC-5 in winter, so 17:00 is 22:00 UTC. */
const WEDNESDAY = at("2026-12-16T12:00:00Z");

describe("the market week", () => {
  it("closes on Friday at 17:00 New York time and opens on Sunday at 17:00", () => {
    expect(marketsOpen(at("2026-12-18T21:59:59Z"))).toBe(true);
    expect(marketsOpen(at("2026-12-18T22:00:00Z"))).toBe(false);
    expect(marketsOpen(at("2026-12-19T12:00:00Z"))).toBe(false);
    expect(marketsOpen(at("2026-12-20T21:59:59Z"))).toBe(false);
    expect(marketsOpen(at("2026-12-20T22:00:00Z"))).toBe(true);
    expect(marketsOpen(WEDNESDAY)).toBe(true);
  });

  it("follows New York's summer time", () => {
    expect(marketsOpen(at("2026-07-10T20:59:59Z"))).toBe(true);
    expect(marketsOpen(at("2026-07-10T21:00:00Z"))).toBe(false);
    expect(marketsOpen(at("2026-07-12T21:00:00Z"))).toBe(true);
  });

  it("gets the weekends right on which New York's clocks change", () => {
    // Forward on Sunday 8 March 2026: closes at UTC-5, opens at UTC-4, so 47 hours.
    expect(lastWeekend(at("2026-03-08T12:00:00Z"))).toEqual({
      from: at("2026-03-06T22:00:00Z"),
      until: at("2026-03-08T21:00:00Z"),
    });
    // Back on Sunday 1 November 2026: 49 hours.
    expect(lastWeekend(at("2026-11-01T12:00:00Z"))).toEqual({
      from: at("2026-10-30T21:00:00Z"),
      until: at("2026-11-01T22:00:00Z"),
    });
  });
});

describe("openMsBetween", () => {
  it("is plain time inside a trading week", () => {
    expect(openMsBetween(at("2026-12-15T12:00:00Z"), WEDNESDAY)).toBe(24 * HOUR);
  });

  it("takes out each weekend in between", () => {
    expect(openMsBetween(at("2026-12-18T12:00:00Z"), at("2026-12-21T12:00:00Z"))).toBe(24 * HOUR);
    expect(openMsBetween(at("2026-12-04T12:00:00Z"), at("2026-12-21T12:00:00Z"))).toBe((17 * 24 - 3 * 48) * HOUR);
  });

  it("counts only the open part when either end is in a weekend", () => {
    expect(openMsBetween(at("2026-12-19T12:00:00Z"), at("2026-12-20T23:00:00Z"))).toBe(HOUR);
    expect(openMsBetween(at("2026-12-18T21:00:00Z"), at("2026-12-19T12:00:00Z"))).toBe(HOUR);
    expect(openMsBetween(at("2026-12-19T12:00:00Z"), at("2026-12-19T18:00:00Z"))).toBe(0);
  });

  it("is never negative", () => {
    expect(openMsBetween(WEDNESDAY, at("2026-12-16T11:00:00Z"))).toBe(0);
  });
});

describe("shouldRun", () => {
  const input = (over: Partial<HostingInput>): HostingInput => ({
    connection: "trading-week",
    enabled: true,
    trialEnded: false,
    keepDeployedUntil: null,
    lastActiveAt: WEDNESDAY,
    now: WEDNESDAY,
    ...over,
  });

  it("runs all trading week, overnight included, so a morning signal finds the account online", () => {
    const lastActiveAt = at("2026-12-15T18:00:00Z");
    for (const now of ["2026-12-15T23:00:00Z", "2026-12-16T03:00:00Z", "2026-12-16T07:00:00Z", "2026-12-17T07:00:00Z"]) {
      expect(shouldRun(input({ lastActiveAt, now: at(now) }))).toBe(true);
    }
  });

  it("stops for the weekend and starts an hour before the markets open", () => {
    const lastActiveAt = at("2026-12-18T15:00:00Z");
    expect(shouldRun(input({ lastActiveAt, now: at("2026-12-18T21:30:00Z") }))).toBe(true);
    expect(shouldRun(input({ lastActiveAt, now: at("2026-12-18T22:00:00Z") }))).toBe(false);
    expect(shouldRun(input({ lastActiveAt, now: at("2026-12-20T20:59:00Z") }))).toBe(false);
    expect(shouldRun(input({ lastActiveAt, now: at("2026-12-20T21:00:00Z") }))).toBe(true);
  });

  it("stops after 3 trading days without use, and a weekend isn't one of them", () => {
    const monday = at("2026-12-14T12:00:00Z");
    expect(shouldRun(input({ lastActiveAt: monday, now: at("2026-12-17T11:59:00Z") }))).toBe(true);
    expect(shouldRun(input({ lastActiveAt: monday, now: at("2026-12-17T12:00:00Z") }))).toBe(false);

    const thursday = at("2026-12-17T18:00:00Z");
    expect(shouldRun(input({ lastActiveAt: thursday, now: at("2026-12-21T09:00:00Z") }))).toBe(true);
    expect(shouldRun(input({ lastActiveAt: thursday, now: at("2026-12-22T18:00:00Z") }))).toBe(false);
  });

  it("runs for a signal whatever the day, until its time is up", () => {
    const saturday = at("2026-12-19T12:00:00Z");
    expect(shouldRun(input({ now: saturday, keepDeployedUntil: at("2026-12-19T18:00:00Z") }))).toBe(true);
    expect(shouldRun(input({ now: saturday, keepDeployedUntil: saturday }))).toBe(false);
  });

  it("runs always-on accounts all the time", () => {
    expect(shouldRun(input({ connection: "always-on", now: at("2026-12-19T12:00:00Z"), lastActiveAt: at("2026-11-01T00:00:00Z") }))).toBe(true);
  });

  it("never runs a disabled account, or one whose free trial has ended, not even for a signal", () => {
    const keepDeployedUntil = at("2026-12-17T00:00:00Z");
    for (const connection of ["trading-week", "always-on"] as const) {
      expect(shouldRun(input({ connection, enabled: false, keepDeployedUntil }))).toBe(false);
      expect(shouldRun(input({ connection, trialEnded: true, keepDeployedUntil }))).toBe(false);
    }
  });
});
