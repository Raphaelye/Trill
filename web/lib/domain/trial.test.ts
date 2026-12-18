import { describe, expect, it } from "vitest";
import { trialAccountKeptUntil, trialState } from "./trial";

const STARTED = new Date("2026-12-16T13:00:00Z");
const ENDS = new Date("2026-12-23T13:00:00Z");
const at = (iso: string) => trialState("trial", STARTED, new Date(iso));

describe("trialState", () => {
  it("doesn't count days before an account has connected", () => {
    expect(trialState("trial", null, new Date("2027-06-01T00:00:00Z"))).toEqual({ status: "waiting" });
  });

  it("runs 7 days to the minute, counting the last one as 1", () => {
    expect(at("2026-12-16T13:00:00Z")).toEqual({ status: "active", endsAt: ENDS, daysLeft: 7 });
    expect(at("2026-12-17T13:00:01Z")).toMatchObject({ daysLeft: 6 });
    expect(at("2026-12-23T12:59:59Z")).toMatchObject({ status: "active", daysLeft: 1 });
    expect(at("2026-12-23T13:00:00Z")).toEqual({ status: "ended", endsAt: ENDS, keptUntil: new Date("2027-01-06T13:00:00Z") });
  });

  it("is nothing on a paid plan, also after a trial", () => {
    expect(trialState("pro", STARTED, new Date("2027-01-01T00:00:00Z"))).toBeNull();
    expect(trialState("premium", null, STARTED)).toBeNull();
  });
});

describe("trialAccountKeptUntil", () => {
  const ADDED = new Date("2026-12-16T09:00:00Z");
  const waiting = trialState("trial", null, ADDED);

  it("is two weeks after adding an account that never connected, since its trial never starts", () => {
    expect(trialAccountKeptUntil(waiting, ADDED)).toEqual(new Date("2026-12-30T09:00:00Z"));
  });

  it("is two weeks after the trial ended, connected or not", () => {
    const ended = at("2026-12-23T13:00:00Z");
    expect(trialAccountKeptUntil(ended, null)).toEqual(new Date("2027-01-06T13:00:00Z"));
    expect(trialAccountKeptUntil(ended, ADDED)).toEqual(new Date("2027-01-06T13:00:00Z"));
  });

  it("is never for a trial in use, an account that connected, or a paid plan", () => {
    expect(trialAccountKeptUntil(at("2026-12-17T00:00:00Z"), ADDED)).toBeNull();
    expect(trialAccountKeptUntil(waiting, null)).toBeNull();
    expect(trialAccountKeptUntil(null, ADDED)).toBeNull();
  });
});
