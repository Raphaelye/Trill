import "server-only";
import { and, asc, count, desc, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { Execution } from "@/lib/domain/executions";
import type { PriceLevels } from "@/lib/domain/signals";
import { SKIP_REASONS, type SkipReasonCode } from "@/lib/domain/skipReasons";
import type { ExecutionView, SignalView } from "./types";

/** Reading the signed-in trader's signals and their orders (PRD §10 signals, executions). */

export type SignalRecord = typeof schema.signals.$inferSelect;
export type ExecutionRecord = typeof schema.executions.$inferSelect;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** IDs come from URLs and the browser: check the shape before Postgres sees it. */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function codeOf(row: ExecutionRecord): Execution["code"] {
  if (!row.codeKind || !row.code) return null;
  if (row.codeKind === "skip" && row.code in SKIP_REASONS) return { kind: "skip", code: row.code as SkipReasonCode };
  return { kind: "error", code: row.code };
}

export function toExecutionView(row: ExecutionRecord): ExecutionView {
  return {
    id: row.id,
    signalId: row.signalId,
    // A deleted account leaves its label behind (PRD §6.2).
    accountId: row.accountId ?? "",
    orderType: row.orderType,
    lotSize: row.lotSize,
    riskAmount: row.riskAmount,
    status: row.status,
    code: codeOf(row),
    message: row.message,
    brokerOrderId: row.brokerOrderId,
    fillPrice: row.fillPrice,
    clientId: row.clientId,
    retryable: row.retryable,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    accountLabel: row.accountLabel,
    currency: row.currency,
  };
}

/** The levels as read, with what the reader missed filled from the final ones, so only real edits show. */
function readLevelsOf(row: SignalRecord): PriceLevels | null {
  const read = row.readLevels;
  if (!read) return null;
  return {
    entry: read.entry ?? row.entry,
    stopLoss: read.stopLoss ?? row.stopLoss,
    takeProfit: read.takeProfit ?? row.takeProfit,
  };
}

export function toSignalView(row: SignalRecord, executions: readonly ExecutionRecord[]): SignalView {
  return {
    signal: {
      id: row.id,
      userId: row.userId,
      direction: row.direction,
      symbol: row.symbol,
      levels: { entry: row.entry, stopLoss: row.stopLoss, takeProfit: row.takeProfit },
      imageKey: row.imageKey ?? "",
      rawParse: row.rawParse,
      wasEdited: row.wasEdited,
      idempotencyKey: row.idempotencyKey,
      status: row.status,
      accountIds: executions.flatMap((e) => (e.accountId ? [e.accountId] : [])),
      createdAt: row.createdAt.toISOString(),
    },
    timeframe: row.timeframe,
    priceDigits: row.priceDigits,
    readLevels: readLevelsOf(row),
    // TODO(backend): a short-lived signed URL once chart images are stored (PRD §6.4, §12).
    imageUrl: null,
    executions: executions.map(toExecutionView),
  };
}

async function withExecutions(rows: readonly SignalRecord[]): Promise<SignalView[]> {
  if (rows.length === 0) return [];
  const executions = await db()
    .select()
    .from(schema.executions)
    .where(
      inArray(
        schema.executions.signalId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(schema.executions.createdAt), asc(schema.executions.accountLabel));
  const bySignal = Map.groupBy(executions, (e) => e.signalId);
  return rows.map((row) => toSignalView(row, bySignal.get(row.id) ?? []));
}

/** The trader's latest signals, newest first. */
export async function signalViews(userId: string, limit = 100): Promise<SignalView[]> {
  const rows = await db()
    .select()
    .from(schema.signals)
    .where(eq(schema.signals.userId, userId))
    .orderBy(desc(schema.signals.createdAt))
    .limit(limit);
  return withExecutions(rows);
}

/** One of this trader's signals; null for anyone else's, however the ID was obtained. */
export async function signalView(userId: string, signalId: unknown): Promise<SignalView | null> {
  if (!isUuid(signalId)) return null;
  const rows = await db()
    .select()
    .from(schema.signals)
    .where(and(eq(schema.signals.id, signalId), eq(schema.signals.userId, userId)))
    .limit(1);
  return (await withExecutions(rows))[0] ?? null;
}

/** Signals sent since the start of the plan's period (all of them when the plan has no period). */
export async function signalsSince(userId: string, since: Date | null): Promise<number> {
  const [row] = await db()
    .select({ value: count() })
    .from(schema.signals)
    .where(and(eq(schema.signals.userId, userId), since ? gte(schema.signals.createdAt, since) : undefined));
  return row?.value ?? 0;
}
