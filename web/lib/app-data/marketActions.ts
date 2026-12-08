"use server";

import { auth } from "@clerk/nextjs/server";
import { unstable_rethrow } from "next/navigation";
import { hasDatabase } from "@/lib/db";
import { hasBroker } from "@/lib/execution/brokers";
import { takeToken } from "@/lib/rate-limit";
import { accountRows } from "./accounts";
import { readLive } from "./live";
import { showChange } from "./showChange";
import type { LiveAccount, LiveMarket } from "./types";

/**
 * The confirmation screen's live figures (PRD §6.7): each online account's balance, open trades
 * and today's loss, and its broker's spec and quote for the symbol on screen. The screen asks
 * every few seconds while it is open; every read is free on MetaApi. A public endpoint like every
 * server action: it reads only the caller's own accounts.
 */

/** A screen polling every 5 s asks 12 times a minute; this leaves room for symbol changes. */
const READS_PER_MINUTE = 40;
const SYMBOL = /^[A-Za-z0-9._#+\-!~]{1,24}$/;

export async function readConfirmMarket(symbol: unknown): Promise<LiveMarket | null> {
  const wanted = typeof symbol === "string" && SYMBOL.test(symbol) ? symbol : null;
  const { userId } = await auth();
  if (!userId || !hasDatabase() || !hasBroker()) return null;
  if (!takeToken(`live:${userId}`, READS_PER_MINUTE, 60_000)) return null;

  try {
    const rows = await accountRows(userId);
    const readings = await readLive(rows, wanted);
    const accounts: Record<string, LiveAccount> = {};
    let symbolsSaved = false;
    for (const [id, reading] of readings) {
      symbolsSaved ||= reading.symbolsSaved;
      const { state, market } = reading;
      accounts[id] = {
        reached: state !== null,
        connected: state?.connected ?? false,
        investor: state?.investor ?? false,
        tradeAllowed: state?.tradeAllowed ?? true,
        balance: state?.balance ?? 0,
        openTrades: state?.openTrades ?? 0,
        dailyLossPct: state?.dailyLossPct ?? 0,
        market: market
          ? { spec: market.spec, quote: market.quote, driftPoints: market.driftPoints, tradable: market.tradable }
          : null,
      };
    }
    // An account's symbols were just learned: the symbol list and the rows re-render with them.
    if (symbolsSaved) showChange();
    return { symbol: wanted, accounts };
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ event: "confirm_market_error", message: String(error).slice(0, 300) }));
    return null;
  }
}
