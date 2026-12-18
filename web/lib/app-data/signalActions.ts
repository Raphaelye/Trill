"use server";

import { randomUUID } from "node:crypto";
import { auth } from "@clerk/nextjs/server";
import { and, eq, inArray } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";
import { after } from "next/server";
import { db, hasDatabase, schema } from "@/lib/db";
import { DIRECTION_LABEL } from "@/lib/domain/direction";
import type { OrderType } from "@/lib/domain/executions";
import { checkLevels } from "@/lib/domain/levels";
import { IDLE_DISCONNECT_HOURS, PLANS } from "@/lib/domain/plans";
import { brokerSkip, planOrder, previewAccount, type AccountPreview } from "@/lib/domain/risk";
import type { PriceLevels } from "@/lib/domain/signals";
import { formatSkipReason, type SkipReasonCode } from "@/lib/domain/skipReasons";
import type { SymbolMarket } from "@/lib/execution/broker";
import { hasBroker } from "@/lib/execution/brokers";
import { drainQueue } from "@/lib/execution/runner";
import { anyDue } from "@/lib/execution/store";
import { takeToken } from "@/lib/rate-limit";
import { toAccountView } from "./accounts";
import type { ActionResult } from "./actions";
import { TRIAL_ENDED, executionsStamp, isInProgress, signalPeriodStart, signalsUsedUp } from "./derive";
import { readLive } from "./live";
import { clientIp } from "./requestInfo";
import { parseExecuteInput } from "./signalInput";
import { isUuid, signalView, signalsSince } from "./signals";
import { showChange } from "./showChange";
import { trialEnded } from "./trial";
import { ensureUser } from "./users";

/**
 * Execute, Retry, and the signal page's progress check (PRD §6.8–§6.10). Each is a public
 * endpoint: each checks the session, and that every account and signal it touches is the
 * caller's (PRD §12). The orders themselves go out from the queue (lib/execution), after the
 * answer has reached the browser.
 */

const NOT_CONNECTED = "Placing orders isn't connected yet, so nothing was sent.";
const SOMETHING_WRONG = "Something in this signal didn't look right. Check it and try again.";
/** Enough for a trader sending to several accounts in turn, tight for an accidental flood (PRD §6.11). */
const EXECUTES_PER_MINUTE = 5;
const RETRIES_PER_MINUTE = 10;

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

function log(event: string, fields: Record<string, unknown>) {
  console.log(JSON.stringify({ event, ...fields }));
}

function logError(event: string, error: unknown, fields: Record<string, unknown> = {}) {
  console.error(JSON.stringify({ event, ...fields, message: String(error).slice(0, 300) }));
}

/** Postgres's unique_violation, however the driver wraps it. */
function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error, depth = 0; e && depth < 4; e = (e as { cause?: unknown }).cause, depth++) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

/**
 * Written on the order so it can be found again after a lost answer (PRD §9.3). MetaApi keeps it in
 * the MetaTrader comment (31 characters at most) and asks for `strategy_position_order` parts:
 * "TR_" + 10 + "_" + 10 hex characters is 24.
 */
function newClientId(): string {
  const hex = randomUUID().replace(/-/g, "");
  return `TR_${hex.slice(0, 10)}_${hex.slice(10, 20)}`;
}

/** Each level is a whole number of the symbol's smallest step. */
function fitsDigits(levels: PriceLevels, digits: number): boolean {
  const scale = 10 ** digits;
  return Object.values(levels).every((v) => Math.abs(v * scale - Math.round(v * scale)) < 1e-6);
}

async function signalByKey(idempotencyKey: string) {
  const [row] = await db()
    .select({ id: schema.signals.id, userId: schema.signals.userId })
    .from(schema.signals)
    .where(eq(schema.signals.idempotencyKey, idempotencyKey))
    .limit(1);
  return row ?? null;
}

/**
 * Execute (PRD §6.8, §6.9): saves the signal and one queued order per ticked account in one
 * transaction, with an audit entry, then starts the queue. The server checks the levels and
 * every account again and works out the order type, lots and risk itself. A ticked account that
 * can no longer trade is saved as skipped with its reason; the rest go ahead (PRD §8).
 */
export async function executeSignal(raw: unknown): Promise<ActionResult<{ signalId: string }>> {
  const input = parseExecuteInput(raw);
  if (!input) return fail(SOMETHING_WRONG);
  const { userId } = await auth();
  if (!userId) return fail("Your session has ended. Log in again, then execute.");
  if (!hasDatabase() || !hasBroker()) return fail(NOT_CONNECTED);
  if (!takeToken(`execute:${userId}`, EXECUTES_PER_MINUTE, 60_000)) {
    return fail("That's a lot of signals at once. Wait a minute, then try again.");
  }

  let signalId: string;
  try {
    // The same confirmation sent again (a double click, an answer lost on the way) is one signal.
    const existing = await signalByKey(input.idempotencyKey);
    if (existing) return existing.userId === userId ? { ok: true, value: { signalId: existing.id } } : fail(SOMETHING_WRONG);

    const user = await ensureUser(userId);
    if (user.executionPaused) return fail("Execution is paused. Resume it to execute.");

    const now = new Date();
    if (trialEnded(user, now)) return fail(TRIAL_ENDED);
    const { signals: limit, signalPeriod } = PLANS[user.plan].limits;
    if (limit !== "unlimited" && (await signalsSince(userId, signalPeriodStart(signalPeriod, now))) >= limit) {
      return fail(signalsUsedUp(user.plan));
    }

    const { direction, symbol, levels } = input;
    if (checkLevels(direction, levels).kind !== "ok") {
      return fail(`These levels don't fit a ${DIRECTION_LABEL[direction]}. Check them and try again.`);
    }

    const rows = await db()
      .select()
      .from(schema.tradingAccounts)
      .where(and(eq(schema.tradingAccounts.userId, userId), inArray(schema.tradingAccounts.id, input.accountIds)));
    // An account that isn't the caller's, or was deleted meanwhile: refuse the lot.
    if (rows.length !== input.accountIds.length) return fail(SOMETHING_WRONG);

    // Every ticked account as its broker sees it now: figures, spec and quote (PRD §6.9, §7.1).
    const live = await readLive(rows, symbol);
    const markets = rows.map((row) => live.get(row.id)?.market).filter((m): m is SymbolMarket => m != null);
    if (markets.length === 0) {
      const starting = rows.some((row) => row.status === "idle" || row.status === "connecting");
      return fail(
        starting
          ? "The accounts you ticked aren't online yet. Wait until they show Ready, then execute."
          : `None of the accounts you ticked can trade ${symbol} right now. Check them and try again.`,
      );
    }
    // Levels must fit every broker's precision; the order type follows the first account's quote,
    // and each account checks it again against its own when its order goes out (lib/execution).
    const digits = Math.min(...markets.map((m) => m.spec.digits));
    if (!fitsDigits(levels, digits)) return fail(`${symbol} is priced to ${digits} decimals.`);
    const reference = markets[0];
    const orderPlan = planOrder(direction, levels.entry, reference.quote, reference.driftPoints * reference.spec.tickSize);
    const orderType: OrderType = orderPlan.near && input.orderChoice === "market" ? "market" : orderPlan.pending;

    signalId = randomUUID();
    const executions = rows.map((row) => {
      const view = toAccountView(row);
      const reading = live.get(row.id);
      const gate = reading ? brokerSkip(reading.state, null) : null;
      let preview: AccountPreview = gate
        ? { kind: "skip", code: gate }
        : previewAccount({
            account: reading ? { ...view.account, brokerSymbols: reading.brokerSymbols } : view.account,
            balance: reading?.state?.balance ?? view.lastKnownBalance,
            openTrades: reading?.state?.openTrades ?? 0,
            dailyLossPct: reading?.state?.dailyLossPct ?? 0,
            symbol,
            levels,
            spec: reading?.market?.spec ?? null,
          });
      if (preview.kind === "ready" && reading?.market && !reading.market.tradable) preview = { kind: "skip", code: "MARKET_CLOSED" };
      const base = {
        signalId,
        accountId: row.id,
        accountLabel: row.label,
        currency: row.currency ?? "",
        orderType,
        clientId: newClientId(),
        queuedAt: now,
        runAt: now,
      };
      if (preview.kind === "ready") {
        return { ...base, status: "queued" as const, lotSize: preview.lots, riskAmount: preview.riskAmount, brokerSymbol: preview.brokerSymbol };
      }
      const code: SkipReasonCode = preview.kind === "skip" ? preview.code : "ACCOUNT_OFFLINE";
      return {
        ...base,
        status: "skipped" as const,
        codeKind: "skip" as const,
        code,
        message: formatSkipReason(code, preview.kind === "skip" ? preview.values : undefined),
        finishedAt: now,
      };
    });
    if (!executions.some((e) => e.status === "queued")) {
      return fail("None of the accounts you ticked can take this signal now. Check them and try again.");
    }

    const read = input.read;
    const wasEdited =
      read !== null &&
      ((read.symbol !== null && read.symbol !== symbol) ||
        (read.entry !== null && read.entry !== levels.entry) ||
        (read.stopLoss !== null && read.stopLoss !== levels.stopLoss) ||
        (read.takeProfit !== null && read.takeProfit !== levels.takeProfit));

    const database = db();
    await database.batch([
      database.insert(schema.signals).values({
        id: signalId,
        userId,
        direction,
        symbol,
        entry: levels.entry,
        stopLoss: levels.stopLoss,
        takeProfit: levels.takeProfit,
        timeframe: input.timeframe,
        priceDigits: digits,
        rawParse: input.rawParse,
        readLevels: read,
        wasEdited,
        idempotencyKey: input.idempotencyKey,
        status: "executing",
      }),
      database.insert(schema.signalAccounts).values(rows.map((row) => ({ signalId, accountId: row.id }))),
      database.insert(schema.executions).values(executions),
      // Accounts started for this signal stay up while its orders go out (lib/app-data/accountUpkeep.ts).
      database
        .update(schema.tradingAccounts)
        .set({ keepDeployedUntil: new Date(now.getTime() + IDLE_DISCONNECT_HOURS * 3_600_000) })
        .where(and(eq(schema.tradingAccounts.userId, userId), inArray(schema.tradingAccounts.id, input.accountIds))),
      database.insert(schema.auditLog).values({
        userId,
        action: "signal.confirm",
        entity: "signal",
        entityId: signalId,
        before: null,
        after: {
          direction,
          symbol,
          levels,
          orderType,
          wasEdited,
          accounts: executions.map((e) => ({ accountId: e.accountId, status: e.status, lots: "lotSize" in e ? e.lotSize : 0 })),
        },
        ip: await clientIp(),
      }),
    ]);
    log("signal_confirmed", {
      signalId,
      symbol,
      orderType,
      queued: executions.filter((e) => e.status === "queued").length,
      skipped: executions.filter((e) => e.status === "skipped").length,
    });
  } catch (error) {
    unstable_rethrow(error);
    if (isUniqueViolation(error)) {
      const again = await signalByKey(input.idempotencyKey).catch(() => null);
      if (again?.userId === userId) return { ok: true, value: { signalId: again.id } };
    }
    logError("signal_confirm_error", error);
    return fail("Couldn't send the signal, so nothing was placed. Try again.");
  }

  after(() => drainQueue());
  showChange();
  return { ok: true, value: { signalId } };
}

/**
 * Retry on the signal's page (PRD §6.10, §9.3): a failure the broker may not repeat, or an
 * unconfirmed order, goes back in the queue. Everything is checked afresh, and an unconfirmed
 * order is looked up at the broker before anything is sent, so a retry never doubles a position.
 */
export async function retryExecution(executionId: unknown): Promise<ActionResult<null>> {
  if (!isUuid(executionId)) return fail("That didn't work. Try again.");
  const { userId } = await auth();
  if (!userId) return fail("Your session has ended. Log in again to retry.");
  if (!hasDatabase() || !hasBroker()) return fail(NOT_CONNECTED);
  if (!takeToken(`retry:${userId}`, RETRIES_PER_MINUTE, 60_000)) return fail("Too many retries at once. Wait a minute.");

  try {
    const [row] = await db()
      .select({
        execution: schema.executions,
        paused: schema.users.executionPaused,
        user: { plan: schema.users.plan, trialStartedAt: schema.users.trialStartedAt },
      })
      .from(schema.executions)
      .innerJoin(schema.signals, eq(schema.signals.id, schema.executions.signalId))
      .innerJoin(schema.users, eq(schema.users.id, schema.signals.userId))
      .where(and(eq(schema.executions.id, executionId), eq(schema.signals.userId, userId)))
      .limit(1);
    if (!row) return fail("That didn't work. Try again.");
    const e = row.execution;
    if (!((e.status === "failed" && e.retryable) || e.status === "unconfirmed")) {
      return fail("This order can't be retried.");
    }
    if (row.paused) return fail("Execution is paused. Resume it to retry.");
    if (trialEnded(row.user, new Date())) return fail(TRIAL_ENDED);

    const now = new Date();
    const database = db();
    // Guarded by the status it was read with, so a double click queues it once.
    const queued = await database
      .update(schema.executions)
      .set({
        status: "queued",
        queuedAt: now,
        runAt: now,
        attempts: 0,
        codeKind: null,
        code: null,
        message: null,
        retryable: false,
        finishedAt: null,
        leaseId: null,
        lockedUntil: null,
        // sentAt stays: an unconfirmed order is looked up before anything is sent.
      })
      .where(and(eq(schema.executions.id, e.id), eq(schema.executions.status, e.status)))
      .returning({ id: schema.executions.id });
    if (queued.length === 0) return { ok: true, value: null };

    await database.batch([
      database.update(schema.signals).set({ status: "executing" }).where(eq(schema.signals.id, e.signalId)),
      database.insert(schema.auditLog).values({
        userId,
        action: "execution.retry",
        entity: "execution",
        entityId: e.id,
        before: { status: e.status, code: e.code },
        after: { status: "queued" },
        ip: await clientIp(),
      }),
    ]);
    log("execution_retry", { executionId: e.id, signalId: e.signalId, was: e.status });
  } catch (error) {
    unstable_rethrow(error);
    logError("execution_retry_error", error, { executionId });
    return fail("Couldn't retry. Try again.");
  }

  after(() => drainQueue());
  showChange();
  return { ok: true, value: null };
}

/**
 * Polled by a signal's page while its orders are on their way. Re-renders the page (and drops
 * the browser's other copies) when anything changed since `seen`, and starts the queue if a job
 * is due with no worker on it, say after a restart.
 */
export async function signalProgress(signalId: unknown, seen: unknown): Promise<{ stamp: string; inFlight: boolean } | null> {
  const { userId } = await auth();
  if (!userId || !hasDatabase()) return null;
  try {
    const view = await signalView(userId, signalId);
    if (!view) return null;
    const stamp = executionsStamp(view.executions);
    const inFlight = isInProgress(view.executions);
    if (inFlight && hasBroker() && (await anyDue(view.signal.id))) after(() => drainQueue());
    if (stamp !== seen) showChange();
    return { stamp, inFlight };
  } catch (error) {
    unstable_rethrow(error);
    logError("signal_progress_error", error);
    return null;
  }
}
