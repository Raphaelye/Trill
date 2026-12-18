"use client";

import { useEffect } from "react";
import { traderIsActive } from "@/lib/app-data/accountActions";

/** Use is recorded to the nearest 10 minutes (traderIsActive), so asking more often adds nothing. */
const EVERY_MS = 10 * 60_000;

/** Across remounts, so moving between pages never asks again early. */
let lastAt = 0;

/**
 * Tells the server the trader is using Trill: on opening it, coming back to its tab, and clicking or
 * typing in it. Their accounts keep running while they do, and start again when they return after a
 * few days away (lib/domain/hosting.ts). A tab left open with nobody there doesn't count.
 */
export function ActivityPing() {
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastAt < EVERY_MS) return;
      lastAt = Date.now();
      // A failed one is simply made up for by the next.
      void traderIsActive().catch(() => undefined);
    };
    ping();
    document.addEventListener("visibilitychange", ping);
    document.addEventListener("pointerdown", ping, { passive: true });
    document.addEventListener("keydown", ping);
    return () => {
      document.removeEventListener("visibilitychange", ping);
      document.removeEventListener("pointerdown", ping);
      document.removeEventListener("keydown", ping);
    };
  }, []);

  return null;
}
