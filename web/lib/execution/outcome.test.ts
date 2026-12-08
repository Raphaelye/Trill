import { describe, expect, it } from "vitest";
import {
  MAX_ATTEMPTS,
  afterPlacing,
  beforeSending,
  unknownOutcome,
  whileUnavailable,
  type JobTiming,
} from "./outcome";

const QUEUED = new Date("2026-12-07T10:00:00Z");
const at = (seconds: number) => new Date(QUEUED.getTime() + seconds * 1000);
const job = (attempts: number): JobTiming => ({ attempts, queuedAt: QUEUED });

describe("afterPlacing (PRD §9.3)", () => {
  it("records a placed pending order and a filled market order", () => {
    expect(afterPlacing({ kind: "placed", orderId: "481" }, job(1), at(1))).toMatchObject({
      kind: "finish",
      status: "placed",
      brokerOrderId: "481",
      fillPrice: null,
    });
    expect(afterPlacing({ kind: "filled", orderId: "482", fillPrice: 1.08421 }, job(1), at(1))).toMatchObject({
      status: "filled",
      fillPrice: 1.08421,
    });
  });

  it("tries a requote twice more at a fresh price, then fails with a retry for the trader", () => {
    const requote = { kind: "rejected", code: "REQUOTE", message: "The price changed.", retry: "requote", retryable: true } as const;
    expect(afterPlacing(requote, job(1), at(1))).toMatchObject({ kind: "again", status: "queued" });
    expect(afterPlacing(requote, job(2), at(2))).toMatchObject({ kind: "again", status: "queued" });
    expect(afterPlacing(requote, job(3), at(3))).toMatchObject({
      kind: "finish",
      status: "failed",
      code: { kind: "error", code: "REQUOTE" },
      retryable: true,
    });
  });

  it("waits 1, 2, then 4 seconds for a busy broker", () => {
    const busy = { kind: "rejected", code: "BUSY", message: "Busy.", retry: "busy", retryable: true } as const;
    const waits = [1, 2, 3].map((attempt) => {
      const update = afterPlacing(busy, job(attempt), at(10));
      return update.kind === "again" ? (update.runAt.getTime() - at(10).getTime()) / 1000 : null;
    });
    expect(waits).toEqual([1, 2, 4]);
    expect(afterPlacing(busy, job(4), at(10))).toMatchObject({ status: "failed" });
  });

  it("doesn't retry invalid stops by itself, and offers a retry only when the broker says so", () => {
    const stops = { kind: "rejected", code: "INVALID_STOPS", message: "Invalid stops.", retry: "no", retryable: false } as const;
    expect(afterPlacing(stops, job(1), at(1))).toMatchObject({ status: "failed", retryable: false });
    expect(afterPlacing({ ...stops, retryable: true }, job(1), at(1))).toMatchObject({ status: "failed", retryable: true });
  });
});

describe("whileUnavailable", () => {
  it("backs off while the broker can't be reached, and says so after a minute", () => {
    const first = whileUnavailable(job(1), at(1));
    expect(first).toMatchObject({ kind: "again", status: "delayed", message: "Waiting for your broker. Trill keeps trying." });
    expect(first.kind === "again" && first.runAt).toEqual(at(3));
    const later = whileUnavailable(job(6), at(70));
    expect(later).toMatchObject({ status: "delayed", message: expect.stringContaining("after a minute") });
    expect(later.kind === "again" && later.runAt).toEqual(at(100));
  });

  it("gives up after three minutes, with nothing placed", () => {
    expect(whileUnavailable(job(9), at(180))).toMatchObject({
      kind: "finish",
      status: "failed",
      code: { code: "BROKER_UNAVAILABLE" },
      retryable: true,
      clearSent: true,
    });
  });
});

describe("beforeSending", () => {
  it("lets a fresh job through", () => {
    expect(beforeSending(job(1), at(2))).toBeNull();
  });

  it("never sends an order more than 5 minutes after it was confirmed", () => {
    expect(beforeSending(job(1), at(5 * 60 + 1))).toMatchObject({ status: "failed", code: { code: "EXPIRED" }, retryable: true });
  });

  it("stops a job that keeps coming back", () => {
    expect(beforeSending(job(MAX_ATTEMPTS + 1), at(10))).toMatchObject({ code: { code: "TOO_MANY_ATTEMPTS" } });
  });
});

describe("unknownOutcome: never send again on a guess", () => {
  it("records the order when the broker has it", () => {
    expect(unknownOutcome({ orderId: "77", filled: true, fillPrice: 3928.58 })).toMatchObject({
      status: "filled",
      brokerOrderId: "77",
    });
  });

  it("is unconfirmed, with a retry that looks first, when it doesn't or can't be asked", () => {
    for (const found of [null, undefined]) {
      const update = unknownOutcome(found);
      expect(update).toMatchObject({ status: "unconfirmed", retryable: true, code: { code: "TIMEOUT" } });
      // An order may still exist: the row keeps sentAt so a retry looks it up first.
      expect(update.kind === "finish" && update.clearSent).toBeFalsy();
    }
  });
});
