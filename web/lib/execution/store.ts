import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { brokerAccountOf, toAccountView } from "@/lib/app-data/accounts";
import { db, schema } from "@/lib/db";
import type { ExecutionStatus, OrderType } from "@/lib/domain/executions";
import type { ClaimedJob, JobContext, JobStore, SentFigures } from "./process";
import type { JobUpdate } from "./outcome";

/**
 * The queue, in Postgres (PRD §11; chosen over Redis on 2026-12-07 so no second service is
 * needed). Each `executions` row is a job. A worker takes due jobs in one statement with
 * FOR UPDATE SKIP LOCKED, so two workers never take the same job, and stamps them with a lease.
 * A job whose lease runs out (its worker stopped) is taken again; process.ts then looks before
 * it sends anything.
 *
 * Plain statements only: Neon's HTTP driver has no interactive transactions, and none is needed.
 */

/** Longer than a job can take (reads 15 s each, placing 25 s), so a live job is never taken twice. */
export const LEASE_SECONDS = 90;

const IN_FLIGHT = sql`('queued', 'placing', 'delayed')`;

function toDate(value: unknown): Date | null {
  if (value == null) return null;
  return value instanceof Date ? value : new Date(String(value));
}

/** Takes up to `limit` due jobs: queued or delayed and due now, or placing with a lapsed lease. */
export async function claimJobs(limit: number): Promise<ClaimedJob[]> {
  const leaseId = randomUUID();
  const result = await db().execute(sql`
    with due as (
      select id, status as prior
      from executions
      where (status in ('queued', 'delayed') and run_at <= now())
         or (status = 'placing' and locked_until < now())
      order by run_at
      limit ${limit}
      for update skip locked
    )
    update executions e
    set status = 'placing',
        lease_id = ${leaseId},
        locked_until = now() + make_interval(secs => ${LEASE_SECONDS}::double precision),
        attempts = e.attempts + 1,
        updated_at = now()
    from due
    where e.id = due.id
    returning e.id, e.signal_id, e.account_id, e.order_type, e.client_id, e.attempts,
              e.queued_at, e.sent_at, due.prior
  `);
  return result.rows.map((row) => ({
    id: String(row.id),
    leaseId,
    prior: row.prior as ExecutionStatus,
    attempts: Number(row.attempts),
    queuedAt: toDate(row.queued_at) ?? new Date(),
    sentAt: toDate(row.sent_at),
    clientId: String(row.client_id),
    orderType: row.order_type as OrderType,
    signalId: String(row.signal_id),
    accountId: row.account_id == null ? null : String(row.account_id),
  }));
}

/** When the next job falls due (a lease running out counts); null when nothing is in flight. */
export async function nextDueAt(): Promise<Date | null> {
  const result = await db().execute(sql`
    select min(case when status = 'placing' then locked_until else run_at end) as next
    from executions
    where status in ${IN_FLIGHT}
  `);
  return toDate(result.rows[0]?.next);
}

/** Whether any job is due now, so a page that is watching can start the worker. */
export async function anyDue(signalId: string): Promise<boolean> {
  const result = await db().execute(sql`
    select 1 from executions
    where signal_id = ${signalId}
      and ((status in ('queued', 'delayed') and run_at <= now())
        or (status = 'placing' and locked_until < now()))
    limit 1
  `);
  return result.rows.length > 0;
}

const leaseHeld = (job: ClaimedJob) =>
  and(eq(schema.executions.id, job.id), eq(schema.executions.leaseId, job.leaseId));

export const dbJobStore: JobStore = {
  async context(job: ClaimedJob): Promise<JobContext | null> {
    const database = db();
    const [signal] = await database
      .select({
        userId: schema.signals.userId,
        direction: schema.signals.direction,
        symbol: schema.signals.symbol,
        entry: schema.signals.entry,
        stopLoss: schema.signals.stopLoss,
        takeProfit: schema.signals.takeProfit,
        paused: schema.users.executionPaused,
      })
      .from(schema.signals)
      .innerJoin(schema.users, eq(schema.users.id, schema.signals.userId))
      .where(eq(schema.signals.id, job.signalId))
      .limit(1);
    if (!signal) return null;

    const [row] = job.accountId
      ? await database
          .select()
          .from(schema.tradingAccounts)
          .where(and(eq(schema.tradingAccounts.id, job.accountId), eq(schema.tradingAccounts.userId, signal.userId)))
          .limit(1)
      : [];

    return {
      userId: signal.userId,
      paused: signal.paused,
      direction: signal.direction,
      symbol: signal.symbol,
      levels: { entry: signal.entry, stopLoss: signal.stopLoss, takeProfit: signal.takeProfit },
      account: row ? { settings: toAccountView(row).account, broker: brokerAccountOf(row) } : null,
    };
  },

  async markSent(job: ClaimedJob, figures: SentFigures): Promise<boolean> {
    const saved = await db()
      .update(schema.executions)
      .set({ sentAt: new Date(), ...figures })
      .where(leaseHeld(job))
      .returning({ id: schema.executions.id });
    return saved.length > 0;
  },

  async finish(job: ClaimedJob, update: JobUpdate): Promise<boolean> {
    const released = { leaseId: null, lockedUntil: null };
    const set: Partial<typeof schema.executions.$inferInsert> =
      update.kind === "finish"
        ? {
            ...released,
            status: update.status,
            codeKind: update.code?.kind ?? null,
            code: update.code?.code ?? null,
            message: update.message,
            retryable: update.retryable,
            finishedAt: new Date(),
            ...(update.brokerOrderId !== undefined ? { brokerOrderId: update.brokerOrderId } : {}),
            ...(update.fillPrice !== undefined ? { fillPrice: update.fillPrice } : {}),
            ...(update.clearSent ? { sentAt: null } : {}),
          }
        : {
            ...released,
            status: update.status,
            runAt: update.runAt,
            message: update.message,
            codeKind: null,
            code: null,
            sentAt: null,
          };
    const saved = await db()
      .update(schema.executions)
      .set(set)
      .where(leaseHeld(job))
      .returning({ id: schema.executions.id });
    return saved.length > 0;
  },

  async settleSignal(signalId: string): Promise<void> {
    await db().execute(sql`
      update signals set status = 'completed'
      where id = ${signalId}
        and status <> 'completed'
        and not exists (select 1 from executions where signal_id = ${signalId} and status in ${IN_FLIGHT})
    `);
  },
};
