import "server-only";
import { and, desc, eq, gt, or } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { JOURNAL_DAYS, type JournalLeg, type JournalTrade } from "./journal";

/**
 * A trader's trades for analytics: each signal with the orders of it that became positions,
 * open ones and those closed in the last JOURNAL_DAYS, as tradeRecorder.ts saved them.
 * Orders that never filled, and orders on other people's accounts, are never read.
 */
export async function journalTrades(userId: string, now: Date): Promise<JournalTrade[]> {
  const s = schema.signals;
  const e = schema.executions;
  const t = schema.trades;
  const rows = await db()
    .select({
      signalId: s.id,
      symbol: s.symbol,
      direction: s.direction,
      timeframe: s.timeframe,
      priceDigits: s.priceDigits,
      entry: s.entry,
      stopLoss: s.stopLoss,
      takeProfit: s.takeProfit,
      note: s.note,
      accountId: e.accountId,
      accountLabel: e.accountLabel,
      currency: e.currency,
      riskAmount: e.riskAmount,
      balanceAtSend: e.balanceAtSend,
      sentAt: e.sentAt,
      state: t.state,
      isDemo: t.isDemo,
      openedAt: t.openedAt,
      closedAt: t.closedAt,
      closePrice: t.closePrice,
      closeReason: t.closeReason,
      profit: t.profit,
      commission: t.commission,
      swap: t.swap,
    })
    .from(t)
    .innerJoin(e, eq(e.id, t.executionId))
    .innerJoin(s, eq(s.id, e.signalId))
    .where(
      and(
        eq(s.userId, userId),
        or(eq(t.state, "open"), and(eq(t.state, "closed"), gt(t.closedAt, new Date(now.getTime() - JOURNAL_DAYS * 86_400_000)))),
      ),
    )
    .orderBy(desc(s.createdAt), e.accountLabel);

  const trades = new Map<string, JournalTrade>();
  for (const row of rows) {
    let trade = trades.get(row.signalId);
    if (!trade) {
      trade = {
        signalId: row.signalId,
        symbol: row.symbol,
        direction: row.direction,
        timeframe: row.timeframe,
        priceDigits: row.priceDigits,
        entry: row.entry,
        stopLoss: row.stopLoss,
        takeProfit: row.takeProfit,
        note: row.note ?? "",
        legs: [],
      };
      trades.set(row.signalId, trade);
    }
    const closed = row.state === "closed";
    const leg: JournalLeg = {
      accountId: row.accountId,
      accountLabel: row.accountLabel,
      isDemo: row.isDemo,
      currency: row.currency,
      riskAmount: row.riskAmount,
      balanceAtSend: row.balanceAtSend,
      state: closed ? "closed" : "open",
      openedAt: (row.openedAt ?? row.sentAt ?? now).toISOString(),
      closedAt: closed && row.closedAt ? row.closedAt.toISOString() : null,
      closePrice: row.closePrice,
      closeReason: row.closeReason,
      result: closed ? (row.profit ?? 0) + (row.commission ?? 0) + (row.swap ?? 0) : null,
    };
    trade.legs.push(leg);
  }
  return [...trades.values()];
}
