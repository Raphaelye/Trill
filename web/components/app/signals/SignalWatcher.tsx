"use client";

import { useEffect } from "react";
import { signalProgress } from "@/lib/app-data/signalActions";

const EVERY_MS = 2000;
/** The queue gives up on an order well before this (lib/execution/outcome.ts MAX_QUEUE_MS). */
const STOP_AFTER_MS = 15 * 60_000;

/**
 * While a signal's orders are on their way, asks the server every two seconds whether anything
 * changed. The server action re-renders the page when it did, so the heading, chips and figures
 * update themselves; this renders nothing. Polling rather than server-sent events (PRD §11): the
 * queue lives in Postgres, which the serverless driver can't wait on, so the server would poll anyway.
 */
export function SignalWatcher({ signalId, stamp, inFlight }: { signalId: string; stamp: string; inFlight: boolean }) {
  useEffect(() => {
    if (!inFlight) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();

    const tick = async () => {
      if (stopped) return;
      // A hidden tab waits; the poll resumes when it is shown again.
      if (document.visibilityState === "visible") {
        const result = await signalProgress(signalId, stamp).catch(() => undefined);
        // A changed stamp re-renders the page, which starts a fresh watcher with the new one.
        if (stopped || result === null || (result && (result.stamp !== stamp || !result.inFlight))) return;
      }
      if (Date.now() - started < STOP_AFTER_MS) timer = setTimeout(tick, EVERY_MS);
    };
    timer = setTimeout(tick, EVERY_MS);

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [signalId, stamp, inFlight]);

  return null;
}
