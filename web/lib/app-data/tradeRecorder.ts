import "server-only";
import { and, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { endedUnfilled, readPosition, type PositionReading, type TradeState } from "@/lib/domain/trades";
import { readHistoryOrder, readPositionDeals, type TradingTarget } from "@/lib/metaapi/trading";
import { log, logError } from "./accountHosting";

/**
 * Reads back how each order Trill placed ended at the broker, for trade analytics (PRD §6.10):
 * a pending order fills or is cancelled, a position closes at its stop, its target or by hand.
 * Part of the upkeep loop (accountUpkeep.ts), so it runs whether or not anyone has Trill open.
 *
 * Only orders Trill sent are read, by their ticket: trades opened by hand in MetaTrader never are
 * (the user's decision, 2026-12-17). Only online accounts are asked, since an account that isn't
 * deployed can't be read and asking again turns into 429; one that was stopped catches up when it
 * runs again. It runs on every plan because reads are free, so a trader who moves to Premium finds
 * the journal already filled in.
 */

/** Orders asked about per run, oldest-checked first. */
const PER_RUN = 60;
const AT_ONCE = 4;
/** The upkeep loop runs every 20 s while an account connects; trades don't need asking that often. */
const RECHECK_MS = 4 * 60_000;
/** A pending order still unfilled after this long is no longer asked about. */
const GIVE_UP_PENDING_MS = 60 * 86_400_000;

interface Due {
  executionId: string;
  status: "placed" | "filled";
  orderType: string;
  brokerOrderId: string;
  prior: TradeState | null;
  isDemo: boolean;
  target: TradingTarget;
}

export async function recordTrades(now = new Date()): Promise<void> {
  const e = schema.executions;
  const t = schema.trades;
  const a = schema.tradingAccounts;
  const rows = await db()
    .select({
      executionId: e.id,
      status: e.status,
      orderType: e.orderType,
      brokerOrderId: e.brokerOrderId,
      prior: t.state,
      isDemo: a.isDemo,
      metaapiAccountId: a.metaapiAccountId,
      region: a.region,
    })
    .from(e)
    .innerJoin(a, eq(a.id, e.accountId))
    .leftJoin(t, eq(t.executionId, e.id))
    .where(
      and(
        inArray(e.status, ["placed", "filled"]),
        isNotNull(e.brokerOrderId),
        eq(a.status, "online"),
        isNotNull(a.metaapiAccountId),
        isNotNull(a.region),
        or(
          isNull(t.executionId),
          and(eq(t.state, "open"), lt(t.checkedAt, new Date(now.getTime() - RECHECK_MS))),
          and(
            eq(t.state, "pending"),
            lt(t.checkedAt, new Date(now.getTime() - RECHECK_MS)),
            gt(e.createdAt, new Date(now.getTime() - GIVE_UP_PENDING_MS)),
          ),
        ),
      ),
    )
    .orderBy(sql`${t.checkedAt} asc nulls first`)
    .limit(PER_RUN);

  const due: Due[] = rows.map((row) => ({
    executionId: row.executionId,
    status: row.status as Due["status"],
    orderType: row.orderType,
    brokerOrderId: row.brokerOrderId!,
    prior: row.prior,
    isDemo: row.isDemo,
    target: { metaapiAccountId: row.metaapiAccountId!, region: row.region! },
  }));
  for (let i = 0; i < due.length; i += AT_ONCE) {
    await Promise.all(
      due.slice(i, i + AT_ONCE).map((order) =>
        recordOne(order, now).catch((error: unknown) => logError("trade_record_error", error, { executionId: order.executionId })),
      ),
    );
  }
}

async function recordOne(order: Due, now: Date): Promise<void> {
  // A position takes the ticket of the order that opened it, so the order's ticket finds its deals.
  const reading = readPosition(await readPositionDeals(order.target, order.brokerOrderId));
  let state: TradeState = reading.state;
  if (state === "pending" && order.orderType !== "market") {
    const ended = await readHistoryOrder(order.target, order.brokerOrderId);
    if (ended && endedUnfilled(ended.state)) state = "unfilled";
  }

  const values = { positionId: order.brokerOrderId, state, isDemo: order.isDemo, checkedAt: now, ...figures(reading) };
  const database = db();
  await database
    .insert(schema.trades)
    .values({ executionId: order.executionId, ...values })
    .onConflictDoUpdate({ target: schema.trades.executionId, set: values });

  // A pending order that has filled is now a position: say so on the signal's page too.
  if (order.status === "placed" && (reading.state === "open" || reading.state === "closed")) {
    await database
      .update(schema.executions)
      .set({ status: "filled", ...(reading.openPrice != null ? { fillPrice: reading.openPrice } : {}) })
      .where(and(eq(schema.executions.id, order.executionId), eq(schema.executions.status, "placed")));
  }
  if (state !== order.prior) log("trade_state", { executionId: order.executionId, from: order.prior, to: state });
}

function figures(reading: PositionReading): Partial<typeof schema.trades.$inferInsert> {
  if (reading.state === "pending") return {};
  const opened = {
    openedAt: reading.openedAt,
    openPrice: reading.openPrice,
    volume: reading.volume,
    profit: reading.profit,
    commission: reading.commission,
    swap: reading.swap,
  };
  if (reading.state === "open") return opened;
  return { ...opened, closedAt: reading.closedAt, closePrice: reading.closePrice, closeReason: reading.closeReason };
}
