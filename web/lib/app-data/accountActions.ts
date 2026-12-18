"use server";

import { auth } from "@clerk/nextjs/server";
import { and, eq, inArray, lt } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";
import { db, hasDatabase, schema } from "@/lib/db";
import { IDLE_DISCONNECT_HOURS, PLANS } from "@/lib/domain/plans";
import type { ConnectionStatus } from "@/lib/domain/accounts";
import { MetaApiError, createAccount, deployAccount, hasMetaApi, readAccount, redeployAccount, updatePassword } from "@/lib/metaapi/api";
import {
  REASON,
  TRILL_REFUSED,
  connectFailure,
  passwordFailure,
  refusedTrill,
  type AddStage,
  type ConnectFailure,
} from "@/lib/metaapi/status";
import { takeToken } from "@/lib/rate-limit";
import {
  adopt,
  isWanted,
  log,
  logError,
  removeForGood,
  saveStartRefusal,
  saveStatus,
  settleAccount,
  settleUnfinished,
  startAccount,
  startDueAccounts,
  trillRefusedHint,
} from "./accountHosting";
import { accountRows, hasOrderOnItsWay, ownedAccountRow, type AccountRow } from "./accounts";
import { rememberAccount, trialEnded, trialRefusal } from "./trial";
import { nudgeUpkeep } from "./accountUpkeep";
import { parseConnectInput, passwordError, type ConnectInputField } from "./connectInput";
import { TRIAL_ENDED, planAllows, signalPeriodStart } from "./derive";
import { clientIp } from "./requestInfo";
import { showChange } from "./showChange";
import { signalsSince } from "./signals";
import { ensureUser } from "./users";

/**
 * Connecting, checking and deleting trading accounts (PRD §6.2). Every export is a public
 * endpoint, so each checks the session and that the account belongs to the caller.
 *
 * Money (PRD §16): adding an account costs $2.13 once and starting it $0.08 plus $0.013 an hour.
 * The starting, checking and stopping itself is in accountHosting.ts, shared with the server's
 * regular check (accountUpkeep.ts), which finishes what a closed page leaves behind.
 */

export type ConnectResult =
  | { kind: "connected"; accountId: string }
  /** MetaApi is still working on it: call again with the same details and `resumeId`. */
  | { kind: "pending"; accountId: string; retryAfterSec: number; stage: AddStage }
  | { kind: "invalid"; errors: Partial<Record<ConnectInputField, string>> }
  | { kind: "failed"; failure: ConnectFailure };

const CONNECT_ATTEMPTS = 6;
const CONNECT_WINDOW_MS = 10 * 60_000;
/**
 * While MetaApi reads a server's settings it says "retry in 60 seconds". Asking every 10 s at most
 * notices the end up to 50 s sooner; its 202 answers cost nothing.
 */
const PENDING_WAIT_MIN_SEC = 3;
const PENDING_WAIT_MAX_SEC = 10;
function failed(message: string, permanent = false): ConnectResult {
  return { kind: "failed", failure: { message, field: null, suggestions: [], permanent } };
}

/** Shown in the MetaApi dashboard: the trader's name for it, plus Trill's row to find it by. */
function metaApiName(row: Pick<AccountRow, "id" | "label">): string {
  return `${row.label} · ${row.id.slice(0, 8)}`;
}

/** MetaApi refused or didn't answer: a network failure or 5xx leaves the outcome unknown. */
function outcomeUnknown(error: unknown): boolean {
  if (error instanceof MetaApiError) return error.status >= 500;
  return true;
}

async function audit(userId: string, action: string, row: Pick<AccountRow, "id" | "label" | "login" | "server" | "platform">) {
  await db()
    .insert(schema.auditLog)
    .values({
      userId,
      action,
      entity: "trading_account",
      entityId: row.id,
      after: { label: row.label, login: row.login, server: row.server, platform: row.platform },
      ip: await clientIp(),
    });
}

/**
 * Adds the account to MetaApi with the trader's master password, which goes straight on to
 * MetaApi and is never stored or logged. The row is written first, so an interrupted attempt is
 * always visible (and findable on MetaApi by login and server); its ID is MetaApi's transaction
 * ID, so repeating the request can't add the account twice.
 */
export async function connectAccount(
  form: Record<ConnectInputField, unknown>,
  resumeId: string | null = null,
): Promise<ConnectResult> {
  const { userId } = await auth();
  if (!userId) return failed("Your session has ended. Log in again to connect an account.");
  if (!hasDatabase() || !hasMetaApi()) {
    return failed("Connecting accounts needs DATABASE_URL and METAAPI_TOKEN in web/.env.local.");
  }
  const parsed = parseConnectInput(form);
  if (!parsed.ok) return { kind: "invalid", errors: parsed.errors };
  const input = parsed.input;

  try {
    let row: AccountRow | null;
    if (resumeId) {
      row = await ownedAccountRow(userId, resumeId);
      if (!row || row.metaapiAccountId || row.login !== input.login || row.server !== input.server) {
        return failed("That attempt has ended. Connect the account again.");
      }
    } else {
      if (!takeToken(`connect:${userId}`, CONNECT_ATTEMPTS, CONNECT_WINDOW_MS)) {
        return failed("Too many attempts. Try again in 10 minutes.");
      }
      const user = await ensureUser(userId);
      if (trialEnded(user, new Date())) return failed(TRIAL_ENDED);
      const existing = await accountRows(userId);
      const limit = PLANS[user.plan].limits.accounts;
      if (limit !== "unlimited" && existing.length >= limit) {
        return failed(`${planAllows(user.plan)}. Change plan or remove an account first.`);
      }
      const same = existing.find((a) => a.login === input.login && a.server === input.server);
      if (same) {
        return { kind: "failed", failure: { message: `This account is already connected as “${same.label}”.`, field: "login", suggestions: [], permanent: true } };
      }
      const refusal = user.plan === "trial" ? await trialRefusal(userId, input) : null;
      if (refusal) return { kind: "failed", failure: { message: refusal, field: "login", suggestions: [], permanent: true } };
      [row] = await db()
        .insert(schema.tradingAccounts)
        .values({
          userId,
          label: input.label,
          login: input.login,
          server: input.server,
          platform: input.platform,
          status: "connecting",
        })
        .returning();
    }

    let result;
    try {
      result = await createAccount(
        {
          name: metaApiName(row),
          login: input.login,
          password: input.password,
          server: input.server,
          platform: input.platform,
        },
        row.id.replaceAll("-", ""),
      );
    } catch (error) {
      unstable_rethrow(error);
      if (outcomeUnknown(error)) {
        // MetaApi may have added it: ask again with the same transaction ID shortly.
        logError("account_connect_retry", error, { accountId: row.id });
        return { kind: "pending", accountId: row.id, retryAfterSec: 5, stage: "login" };
      }
      const metaError = error as MetaApiError;
      logError("account_connect_refused", metaError, { accountId: row.id, ...trillRefusedHint(metaError) });
      await db().delete(schema.tradingAccounts).where(eq(schema.tradingAccounts.id, row.id));
      if (refusedTrill(metaError.status)) return failed(TRILL_REFUSED);
      return { kind: "failed", failure: connectFailure(metaError.status, metaError.body, metaError.retryAfterSec) };
    }

    const secondsSoFar = Math.round((Date.now() - row.createdAt.getTime()) / 1000);
    if (result.kind === "pending") {
      log("account_connect_pending", { accountId: row.id, stage: result.stage, retryAfterSec: result.retryAfterSec, secondsSoFar });
      const retryAfterSec = Math.min(PENDING_WAIT_MAX_SEC, Math.max(PENDING_WAIT_MIN_SEC, result.retryAfterSec));
      return { kind: "pending", accountId: row.id, retryAfterSec, stage: result.stage };
    }

    const now = new Date();
    await db()
      .update(schema.tradingAccounts)
      .set({ metaapiAccountId: result.id, status: "connecting", deployedAt: now, statusReason: null, keepDeployedUntil: null })
      .where(eq(schema.tradingAccounts.id, row.id));
    await rememberAccount(userId, row);
    await audit(userId, "account.connect", row);
    log("account_added", { accountId: row.id, metaapiAccountId: result.id, platform: input.platform, secondsToAdd: secondsSoFar });
    nudgeUpkeep();
    showChange();
    return { kind: "connected", accountId: row.id };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_connect_error", error);
    return failed("Something went wrong connecting the account. Try again.");
  }
}

/**
 * The browser stopped waiting on MetaApi. MetaApi may still be checking the login and add the
 * account later, so the row stays (the account page keeps watching it); if MetaApi has added it
 * already, the row is linked to it now. `kept` is false only when the row is gone.
 */
export async function abandonConnect(accountId: string): Promise<{ kept: boolean }> {
  const { userId } = await auth();
  if (!userId || !hasDatabase()) return { kept: false };
  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) return { kept: false };
    if (!row.metaapiAccountId && (await adopt(row))) showChange();
    return { kept: true };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_abandon_error", error, { accountId });
    return { kept: true };
  }
}

/**
 * Asks MetaApi how a connecting account is doing and saves the answer. A page showing the account
 * calls this every few seconds while the status is "connecting", so the trader sees the end of it
 * at once; with no page open, the server's regular check gets there within seconds too.
 *
 * Null means there's nothing to watch (signed out, no backend, the account is gone). A status of
 * null means this check failed (MetaApi slow or unreachable): the caller asks again, since one
 * failed check mustn't leave an account "connecting" with nobody looking.
 */
export async function refreshAccountStatus(accountId: string): Promise<{ status: ConnectionStatus | null } | null> {
  const { userId } = await auth();
  if (!userId || !hasDatabase() || !hasMetaApi()) return null;
  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) {
      // Dropped by the regular check, or deleted in another tab.
      showChange();
      return null;
    }
    if (!row.metaapiAccountId) {
      const outcome = await settleUnfinished(row);
      if (outcome !== "waiting") showChange();
      return outcome === "dropped" ? null : { status: row.status };
    }

    const [user, state] = await Promise.all([ensureUser(userId), readAccount(row.metaapiAccountId)]);
    const now = new Date();
    const { status, changed } = await settleAccount(row, state, isWanted(row, user, now), now);
    // The page that asks still shows "connecting": anything else is news to it, also when the
    // regular check saved it first.
    if (changed || status !== "connecting") showChange();
    return { status };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_refresh_error", error, { accountId });
    return { status: null };
  }
}

/** Use is recorded to the nearest 10 minutes; the app asks no more often (ActivityPing.tsx). */
const ACTIVE_EVERY_MS = 10 * 60_000;

/**
 * The trader is using Trill: their accounts keep running (lib/domain/hosting.ts), and any that were
 * stopped while they were away start now, rather than when they need them for a signal.
 */
export async function traderIsActive(): Promise<void> {
  const { userId } = await auth();
  if (!userId || !hasDatabase()) return;
  try {
    const now = new Date();
    const user = await ensureUser(userId);
    if (now.getTime() - user.lastActiveAt.getTime() >= ACTIVE_EVERY_MS) await saveActive(userId, now);
    if (!hasMetaApi()) return;
    if ((await startDueAccounts({ ...user, lastActiveAt: now }, now)) > 0) {
      nudgeUpkeep();
      showChange();
    }
  } catch (error) {
    unstable_rethrow(error);
    logError("trader_active_error", error);
  }
}

async function saveActive(userId: string, now: Date): Promise<void> {
  await db()
    .update(schema.users)
    .set({ lastActiveAt: now })
    .where(and(eq(schema.users.id, userId), lt(schema.users.lastActiveAt, now)));
}

export type RestartResult = { ok: true } | { ok: false; message: string };

/**
 * "Try again" on an offline account: starts it on MetaApi again, without asking for the password
 * or adding it anew. Costs a start ($0.08) plus running time until it connects or times out; then
 * the account page's watcher takes over as after adding it.
 */
export async function restartAccount(accountId: string): Promise<RestartResult> {
  const { userId } = await auth();
  if (!userId) return { ok: false, message: "Your session has ended. Log in again to try again." };
  if (!hasDatabase() || !hasMetaApi()) return { ok: false, message: "Starting accounts needs the database and MetaApi." };
  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) return { ok: false, message: "That account is gone." };
    if (row.status !== "offline" || !row.metaapiAccountId || row.statusReason === REASON.gone) {
      showChange();
      return { ok: false, message: "This account can't be started from here. Reload the page." };
    }
    if (trialEnded(await ensureUser(userId), new Date())) return { ok: false, message: TRIAL_ENDED };
    if (!takeToken(`connect:${userId}`, CONNECT_ATTEMPTS, CONNECT_WINDOW_MS)) {
      return { ok: false, message: "Too many attempts. Try again in 10 minutes." };
    }

    try {
      // A signal may be waiting on it, so how long that keeps it up stays as it was.
      if (!(await startAccount(row, new Date(), { startFailures: 0 }))) {
        showChange();
        return { ok: true };
      }
    } catch (error) {
      unstable_rethrow(error);
      if (outcomeUnknown(error)) {
        logError("account_restart_error", error, { accountId: row.id });
        return { ok: false, message: "Trill couldn't reach MetaApi. Try again in a minute." };
      }
      const refusal = error as MetaApiError;
      logError("account_restart_refused", refusal, { accountId: row.id, ...trillRefusedHint(refusal) });
      if (refusedTrill(refusal.status)) return { ok: false, message: TRILL_REFUSED };
      const lasting = await saveStartRefusal(row, refusal);
      if (lasting) showChange();
      if (lasting === "gone") return { ok: false, message: REASON.gone };
      // The account page has no Try again for this status.
      if (lasting === "auth") return { ok: false, message: "Your broker no longer accepts this account's password." };
      return { ok: false, message: connectFailure(refusal.status, refusal.body, refusal.retryAfterSec).message };
    }

    await audit(userId, "account.restart", row);
    log("account_restarted", { accountId: row.id, metaapiAccountId: row.metaapiAccountId, previousReason: row.statusReason });
    nudgeUpkeep();
    showChange();
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_restart_error", error, { accountId });
    return { ok: false, message: "Something went wrong starting the account. Try again." };
  }
}

export type ReconnectResult =
  | { ok: true }
  /** `permanent`: the same password would be refused again, which MetaApi charges for (PRD §16). */
  | { ok: false; message: string; field: "password" | null; permanent: boolean };

function notReconnected(message: string, field: "password" | null = null, permanent = false): ReconnectResult {
  return { ok: false, message, field, permanent };
}

/**
 * "Reconnect": the trader changed the account's master password at the broker. The new one goes
 * straight on to MetaApi, never stored or logged, and the account starts again with it; its risk
 * rules, symbol map and history stay. A refused password changes nothing. Costs one start ($0.08)
 * plus running time, after which the account page's watcher takes over as after adding it.
 */
export async function reconnectAccount(accountId: string, password: unknown): Promise<ReconnectResult> {
  const { userId } = await auth();
  if (!userId) return notReconnected("Your session has ended. Log in again to reconnect this account.");
  if (!hasDatabase() || !hasMetaApi()) return notReconnected("Reconnecting accounts needs the database and MetaApi.");
  const typed = typeof password === "string" ? password : "";
  const problem = passwordError(typed);
  if (problem) return notReconnected(problem, "password");

  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) return notReconnected("That account is gone.");
    if (!row.metaapiAccountId || row.statusReason === REASON.gone) {
      return notReconnected("MetaApi doesn't have this account, so there's nothing to reconnect. Delete it and connect it again.");
    }
    if (trialEnded(await ensureUser(userId), new Date())) return notReconnected(TRIAL_ENDED);
    if (row.status === "online" && (await hasOrderOnItsWay(row.id))) {
      return notReconnected("An order is on its way to this account. Try again when it's placed.");
    }
    if (!takeToken(`connect:${userId}`, CONNECT_ATTEMPTS, CONNECT_WINDOW_MS)) {
      return notReconnected("Too many attempts. Try again in 10 minutes.");
    }

    let saved = false;
    try {
      const state = await readAccount(row.metaapiAccountId);
      if (!state) {
        await saveStatus(row, { status: "offline", statusReason: REASON.gone });
        showChange();
        return notReconnected(REASON.gone);
      }
      await updatePassword(row.metaapiAccountId, { name: metaApiName(row), server: row.server, password: typed });
      saved = true;
      const command = state.state === "UNDEPLOYED" ? deployAccount : redeployAccount;
      // The regular check may have changed the status since it was read: once more from what it is now.
      const started =
        (await startAccount(row, new Date(), { startFailures: 0 }, command)) ||
        (await startAgain(userId, row.id));
      if (!started) return notReconnected("MetaApi has the new password, but the account didn't restart. Try again.");
    } catch (error) {
      unstable_rethrow(error);
      const refusal = error instanceof MetaApiError ? error : null;
      logError(saved ? "account_reconnect_start_error" : "account_reconnect_refused", error, { accountId: row.id, ...trillRefusedHint(error) });
      if (refusal && refusedTrill(refusal.status)) return notReconnected(TRILL_REFUSED);
      if (saved && refusal && (await saveStartRefusal(row, refusal))) showChange();
      if (refusal && !outcomeUnknown(refusal)) {
        const { message, field, permanent } = passwordFailure(refusal.status, refusal.body, refusal.retryAfterSec);
        return notReconnected(message, field === "password" ? field : null, permanent);
      }
      return notReconnected(
        saved
          ? "MetaApi has the new password, but didn't restart the account. Try again in a minute."
          : "Trill couldn't reach MetaApi. Try again in a minute.",
      );
    }

    await audit(userId, "account.reconnect", row);
    log("account_reconnected", { accountId: row.id, metaapiAccountId: row.metaapiAccountId, wasStatus: row.status });
    nudgeUpkeep();
    showChange();
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_reconnect_error", error, { accountId });
    return notReconnected("Something went wrong reconnecting the account. Try again.");
  }
}

async function startAgain(userId: string, accountId: string): Promise<boolean> {
  const row = await ownedAccountRow(userId, accountId);
  return row !== null && startAccount(row, new Date(), { startFailures: 0 }, redeployAccount);
}

/** Starts per trader: a few charts in a row reuse the running accounts; this stops a loop. */
const SIGNAL_STARTS = 4;
const SIGNAL_START_WINDOW_MS = 10 * 60_000;

/**
 * The trader has begun a signal (picked a chart): accounts that aren't running start now, and all
 * of them stay up for IDLE_DISCONNECT_HOURS, whatever their plan's hours are (PRD §6.2, §16). On a
 * trading-week plan they are normally running already; this is for weekends. Each start costs $0.08
 * plus running time, so none happens once the plan's signals are used up.
 */
export async function startAccountsForSignal(): Promise<{ started: number }> {
  const { userId } = await auth();
  if (!userId || !hasDatabase() || !hasMetaApi()) return { started: 0 };
  try {
    const user = await ensureUser(userId);
    const now = new Date();
    await saveActive(userId, now);
    if (trialEnded(user, now)) return { started: 0 };
    const { signals: limit, signalPeriod } = PLANS[user.plan].limits;
    if (limit !== "unlimited" && (await signalsSince(userId, signalPeriodStart(signalPeriod, now))) >= limit) {
      return { started: 0 };
    }

    const keepDeployedUntil = new Date(now.getTime() + IDLE_DISCONNECT_HOURS * 3_600_000);
    const rows = (await accountRows(userId)).filter((row) => row.enabled && row.metaapiAccountId);
    const running = rows.filter((row) => row.status === "online" || row.status === "connecting");
    if (running.length > 0) {
      await db()
        .update(schema.tradingAccounts)
        .set({ keepDeployedUntil })
        .where(inArray(schema.tradingAccounts.id, running.map((row) => row.id)));
    }

    const idle = rows.filter((row) => row.status === "idle");
    if (idle.length === 0 || !takeToken(`signal-start:${userId}`, SIGNAL_STARTS, SIGNAL_START_WINDOW_MS)) return { started: 0 };
    let started = 0;
    for (const row of idle) {
      try {
        if (!(await startAccount(row, now, { keepDeployedUntil }))) continue;
      } catch (error) {
        unstable_rethrow(error);
        logError("account_signal_start_error", error, { accountId: row.id, ...trillRefusedHint(error) });
        await saveStartRefusal(row, error);
        continue;
      }
      started++;
      await audit(userId, "account.start_for_signal", row);
      log("account_started_for_signal", { accountId: row.id, metaapiAccountId: row.metaapiAccountId });
    }
    if (started > 0) {
      nudgeUpkeep();
      showChange();
    }
    return { started };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_signal_start_error", error);
    return { started: 0 };
  }
}

/** The trader deletes one of their accounts, from MetaApi and from Trill (removeForGood). */
export async function deleteAccount(accountId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { userId } = await auth();
  if (!userId) return { ok: false, message: "Your session has ended. Log in again to delete this account." };
  if (!hasDatabase() || !hasMetaApi()) return { ok: false, message: "Deleting accounts needs the database and MetaApi." };
  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) return { ok: false, message: "That account is already gone." };
    await removeForGood(row, "account.delete", await clientIp());
    showChange();
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_delete_error", error, { accountId });
    return { ok: false, message: "Couldn't remove it from MetaApi. Try again in a minute." };
  }
}
