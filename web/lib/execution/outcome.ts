import { formatSkipReason, type SkipReasonCode } from "@/lib/domain/skipReasons";
import type { FoundOrder, PlaceResult } from "./broker";

/**
 * What a job's row becomes after each step (PRD §9.3), as plain data, so the rules about
 * retrying, waiting and giving up are tested without a database or a broker.
 */

/** Requotes and off quotes are tried this many times in all (the first try and 2 more). */
export const REQUOTE_TRIES = 3;
/** A busy trade context or server is tried this many times, waiting 1 s, 2 s, then 4 s. */
export const BUSY_TRIES = 4;
/** While the broker can't be reached, wait this long between tries (the last repeats)... */
export const UNAVAILABLE_BACKOFF_MS = [2_000, 5_000, 10_000, 20_000, 30_000];
/** ...say so after a minute (PRD §9.3: tell the trader past about 60 seconds)... */
export const UNAVAILABLE_NOTICE_MS = 60_000;
/** ...and stop after three, so nothing goes out long after the trader confirmed it. */
export const UNAVAILABLE_GIVE_UP_MS = 3 * 60_000;
/**
 * An order not sent this long after it was queued isn't sent at all: the trader confirmed it
 * against the prices of that moment. It is marked failed, and Retry checks everything afresh.
 */
export const MAX_QUEUE_MS = 5 * 60_000;
/** A job taken this many times without settling stops, whatever the reason. */
export const MAX_ATTEMPTS = 12;

export type FinalStatus = "placed" | "filled" | "skipped" | "failed" | "unconfirmed";

export type JobUpdate =
  /** The job is done. */
  | {
      kind: "finish";
      status: FinalStatus;
      code: { kind: "skip" | "error"; code: string } | null;
      message: string | null;
      retryable: boolean;
      brokerOrderId?: string;
      fillPrice?: number | null;
      /** No order can exist at the broker, so there is nothing to look up before a retry. */
      clearSent?: boolean;
    }
  /** The worker takes it again from `runAt`. Nothing was placed, so `sentAt` is cleared. */
  | { kind: "again"; status: "queued" | "delayed"; runAt: Date; message: string | null };

export interface JobTiming {
  /** Times the worker has taken this job, this one included. */
  attempts: number;
  queuedAt: Date;
}

export function skipped(code: SkipReasonCode, values?: Record<string, string | number>): JobUpdate {
  return {
    kind: "finish",
    status: "skipped",
    code: { kind: "skip", code },
    message: formatSkipReason(code, values),
    retryable: false,
    clearSent: true,
  };
}

export function failed(code: string, message: string, retryable: boolean): JobUpdate {
  return { kind: "finish", status: "failed", code: { kind: "error", code }, message, retryable, clearSent: true };
}

/** An order the broker reported, straight away or when found by its clientId. */
export function recorded(found: { orderId: string; filled: boolean; fillPrice: number | null }): JobUpdate {
  return {
    kind: "finish",
    status: found.filled ? "filled" : "placed",
    code: null,
    message: null,
    retryable: false,
    brokerOrderId: found.orderId,
    fillPrice: found.filled ? found.fillPrice : null,
  };
}

/**
 * Before anything is sent: an order that has waited too long, or a job that keeps coming back,
 * stops here. Null means go ahead.
 */
export function beforeSending(job: JobTiming, now: Date): JobUpdate | null {
  if (now.getTime() - job.queuedAt.getTime() > MAX_QUEUE_MS) {
    return failed(
      "EXPIRED",
      "Not sent within 5 minutes of your confirmation, so nothing was placed. Prices may have moved.",
      true,
    );
  }
  if (job.attempts > MAX_ATTEMPTS) {
    return failed("TOO_MANY_ATTEMPTS", "Trill couldn't place this order, so nothing was placed.", true);
  }
  return null;
}

/** The broker couldn't be reached before or while sending, and nothing was placed. */
export function whileUnavailable(job: JobTiming, now: Date): JobUpdate {
  const waited = now.getTime() - job.queuedAt.getTime();
  if (waited >= UNAVAILABLE_GIVE_UP_MS) {
    return failed("BROKER_UNAVAILABLE", "Trill couldn't reach your broker, so nothing was placed.", true);
  }
  const wait = UNAVAILABLE_BACKOFF_MS[Math.min(job.attempts - 1, UNAVAILABLE_BACKOFF_MS.length - 1)];
  return {
    kind: "again",
    status: "delayed",
    runAt: new Date(now.getTime() + wait),
    message:
      waited >= UNAVAILABLE_NOTICE_MS
        ? "Still waiting for your broker after a minute. Trill keeps trying for up to 3 minutes."
        : "Waiting for your broker. Trill keeps trying.",
  };
}

export function afterPlacing(result: PlaceResult, job: JobTiming, now: Date): JobUpdate {
  switch (result.kind) {
    case "placed":
      return recorded({ orderId: result.orderId, filled: false, fillPrice: null });
    case "filled":
      return recorded({ orderId: result.orderId, filled: true, fillPrice: result.fillPrice });
    case "rejected": {
      if (result.retry === "requote" && job.attempts < REQUOTE_TRIES) {
        return { kind: "again", status: "queued", runAt: new Date(now.getTime() + 500), message: null };
      }
      if (result.retry === "busy" && job.attempts < BUSY_TRIES) {
        const wait = 1000 * 2 ** (job.attempts - 1);
        return { kind: "again", status: "queued", runAt: new Date(now.getTime() + wait), message: null };
      }
      // Out of automatic tries, a requote or a busy server may still clear for the trader.
      const retryable = result.retry !== "no" || result.retryable;
      return failed(result.code, result.message, retryable);
    }
  }
}

/**
 * No answer from the broker, or an answer that can't be trusted: never send again blindly
 * (PRD §9.3). `found` is what looking the order up by its clientId turned up; `undefined` when
 * even that failed. Not found is "Unconfirmed, verify on broker", with a retry that looks again
 * before it sends anything.
 */
export function unknownOutcome(found: FoundOrder | null | undefined): JobUpdate {
  if (found) return recorded(found);
  return {
    kind: "finish",
    status: "unconfirmed",
    code: { kind: "error", code: "TIMEOUT" },
    message: "The order timed out and Trill couldn't confirm it at the broker.",
    retryable: true,
  };
}
