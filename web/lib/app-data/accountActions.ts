"use server";

import { auth } from "@clerk/nextjs/server";
import { and, eq, inArray } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";
import { db, hasDatabase, schema } from "@/lib/db";
import { IDLE_DISCONNECT_HOURS, PLANS } from "@/lib/domain/plans";
import type { ConnectionStatus } from "@/lib/domain/accounts";
import {
  MetaApiError,
  createAccount,
  deployAccount,
  findAccounts,
  hasMetaApi,
  readAccount,
  removeAccount,
  undeployAccount,
} from "@/lib/metaapi/api";
import { readAccountInformation, readSymbols } from "@/lib/metaapi/trading";
import {
  REASON,
  TRILL_REFUSED,
  connectFailure,
  decideStatus,
  errorCode,
  refusedTrill,
  type AddStage,
  type ConnectFailure,
} from "@/lib/metaapi/status";
import { takeToken } from "@/lib/rate-limit";
import { accountRows, ownedAccountRow, type AccountRow } from "./accounts";
import { parseConnectInput, type ConnectInputField } from "./connectInput";
import { signalPeriodStart } from "./derive";
import { clientIp } from "./requestInfo";
import { showChange } from "./showChange";
import { signalsSince } from "./signals";
import { ensureUser } from "./users";

/**
 * Connecting, checking and deleting trading accounts (PRD §6.2). Every export is a public
 * endpoint, so each checks the session and that the account belongs to the caller.
 *
 * Money (PRD §16): adding an account costs $2.13 once and starting it $0.08 plus $0.013 an hour.
 * On-demand plans stop the account as soon as its first connection succeeds; nothing here leaves
 * an account running that the trader can't see.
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
/**
 * A row whose adding was interrupted (MetaApi answered "still checking" and the trader left) is
 * looked for on MetaApi from a minute on, and dropped after 15 minutes without a match.
 * MetaApi finishes such a request on its own; dropping the row sooner could leave an account
 * MetaApi bills for that Trill no longer shows.
 */
const UNFINISHED_LOOK_AFTER_MS = 60_000;
const UNFINISHED_SEARCH_EVERY_MS = 30_000;
const UNFINISHED_GIVE_UP_MS = 15 * 60_000;

function failed(message: string, permanent = false): ConnectResult {
  return { kind: "failed", failure: { message, field: null, suggestions: [], permanent } };
}

function log(event: string, fields: Record<string, unknown>) {
  console.info(JSON.stringify({ event, ...fields }));
}

function logError(event: string, error: unknown, fields: Record<string, unknown> = {}) {
  const detail =
    error instanceof MetaApiError
      ? { status: error.status, error: error.body?.error, code: error.body?.details, message: error.body?.message }
      : { message: String(error).slice(0, 300) };
  console.error(JSON.stringify({ event, ...fields, ...detail }));
}

/** For the server log when MetaApi refuses Trill itself: where to look. */
function trillRefusedHint(error: MetaApiError): Record<string, string> {
  return refusedTrill(error.status) ? { hint: "Check METAAPI_TOKEN and the balance on MetaApi's billing page." } : {};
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
      const plan = PLANS[user.plan];
      const existing = await accountRows(userId);
      const limit = plan.limits.accounts;
      if (limit !== "unlimited" && existing.length >= limit) {
        return failed(`${plan.name} allows ${limit} ${limit === 1 ? "account" : "accounts"}. Change plan or remove an account first.`);
      }
      const same = existing.find((a) => a.login === input.login && a.server === input.server);
      if (same) {
        return { kind: "failed", failure: { message: `This account is already connected as “${same.label}”.`, field: "login", suggestions: [], permanent: true } };
      }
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
          // Shown in the MetaApi dashboard: the trader's name for it, plus Trill's row to find it by.
          name: `${input.label} · ${row.id.slice(0, 8)}`,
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
    await audit(userId, "account.connect", row);
    log("account_added", { accountId: row.id, metaapiAccountId: result.id, platform: input.platform, secondsToAdd: secondsSoFar });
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

/** Links a row to the MetaApi account its interrupted adding made, if MetaApi has one. */
async function adopt(row: AccountRow): Promise<boolean> {
  const ids = await unclaimedMetaApiIds(row);
  if (ids.length === 0) return false;
  await db()
    .update(schema.tradingAccounts)
    .set({ metaapiAccountId: ids[0], status: "connecting", deployedAt: new Date(), statusReason: null, keepDeployedUntil: null })
    .where(eq(schema.tradingAccounts.id, row.id));
  log("account_adopted", { accountId: row.id, metaapiAccountId: ids[0] });
  return true;
}

/** When this server last searched MetaApi for each unfinished row, to search at most twice a minute. */
const lastSearch = new Map<string, number>();

/**
 * A row whose adding was interrupted before MetaApi gave its ID: link it once MetaApi shows the
 * account, and drop it if nothing appears in UNFINISHED_GIVE_UP_MS.
 */
async function settleUnfinished(row: AccountRow): Promise<{ status: ConnectionStatus } | null> {
  const age = Date.now() - row.createdAt.getTime();
  const searched = lastSearch.get(row.id) ?? 0;
  if (age < UNFINISHED_LOOK_AFTER_MS || Date.now() - searched < UNFINISHED_SEARCH_EVERY_MS) {
    return { status: row.status };
  }
  lastSearch.set(row.id, Date.now());
  if (await adopt(row)) {
    lastSearch.delete(row.id);
    showChange();
    return { status: "connecting" };
  }
  if (age < UNFINISHED_GIVE_UP_MS) return { status: row.status };
  lastSearch.delete(row.id);
  await db().delete(schema.tradingAccounts).where(eq(schema.tradingAccounts.id, row.id));
  log("account_unfinished_removed", { accountId: row.id, ageMinutes: Math.round(age / 60_000) });
  showChange();
  return null;
}

/** MetaApi accounts with this row's login and server that no Trill row points at yet. */
async function unclaimedMetaApiIds(row: AccountRow): Promise<string[]> {
  const ids = await findAccounts(row.login, row.server);
  if (ids.length === 0) return [];
  const claimed = await db()
    .select({ id: schema.tradingAccounts.metaapiAccountId })
    .from(schema.tradingAccounts)
    .where(inArray(schema.tradingAccounts.metaapiAccountId, ids));
  const taken = new Set(claimed.map((c) => c.id));
  return ids.filter((id) => !taken.has(id));
}

/**
 * Asks MetaApi how a connecting account is doing and saves the answer. The account page calls
 * this every few seconds while the status is "connecting". On first reaching the broker it reads
 * the balance and broker name, logs how long the connection took, and stops the account again on
 * plans that start accounts only for signals.
 */
export async function refreshAccountStatus(accountId: string): Promise<{ status: ConnectionStatus } | null> {
  const { userId } = await auth();
  if (!userId || !hasDatabase() || !hasMetaApi()) return null;
  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) return null;

    if (!row.metaapiAccountId) return await settleUnfinished(row);

    const state = await readAccount(row.metaapiAccountId);
    const now = new Date();
    if (!state) {
      if (await saveStatus(row, { status: "offline", statusReason: REASON.gone })) showChange();
      return { status: "offline" };
    }

    const decision = decideStatus({
      state: state.state,
      connectionStatus: state.connectionStatus,
      current: { status: row.status, deployedAt: row.deployedAt, connectedAt: row.connectedAt },
      now,
    });
    const update: Partial<typeof schema.tradingAccounts.$inferInsert> = {
      status: decision.status,
      statusReason: decision.reason,
    };
    const region = state.region ?? row.region;
    if (region && region !== row.region) update.region = region;

    if (decision.status === "online" && region) {
      const target = { metaapiAccountId: row.metaapiAccountId, region };
      const info = await readAccountInformation(target).catch((error: unknown) => {
        logError("account_information_error", error, { accountId: row.id });
        return null;
      });
      if (decision.justConnected && !info) {
        // Connected, but the terminal hasn't synced the account yet: keep showing "connecting".
        return { status: row.status };
      }
      if (info) {
        Object.assign(update, {
          broker: info.broker || row.broker,
          currency: info.currency,
          isDemo: info.isDemo,
          balance: info.balance,
          equity: info.equity,
          freeMargin: info.freeMargin,
          figuresAt: now,
        });
      }
      if (decision.justConnected) {
        update.connectedAt = now;
        log("account_connected", {
          accountId: row.id,
          secondsToConnect: row.deployedAt ? Math.round((now.getTime() - row.deployedAt.getTime()) / 1000) : null,
          region,
          isDemo: info?.isDemo,
        });
        // The broker's symbol names, so unmapped symbols resolve while the account is idle.
        const symbols = await readSymbols(target).catch((error: unknown) => {
          logError("account_symbols_error", error, { accountId: row.id });
          return [];
        });
        if (symbols.length > 0) {
          update.brokerSymbols = symbols;
          update.brokerSymbolsAt = now;
        }
        // A start that only checks the account works (adding it, Try again) ends here on plans
        // that connect on demand. A start for a signal stays up until accountUpkeep.ts stops it.
        const user = await ensureUser(userId);
        const keptForSignal = row.keepDeployedUntil != null && row.keepDeployedUntil > now;
        if (PLANS[user.plan].connection === "on-demand" && !keptForSignal) {
          await undeployAccount(row.metaapiAccountId);
          update.status = "idle";
        }
      }
    }

    if (decision.undeploy) {
      await undeployAccount(row.metaapiAccountId);
      log("account_connect_timeout", { accountId: row.id, state: state.state, connectionStatus: state.connectionStatus });
    }
    if (decision.reason === REASON.stopped && row.status !== "offline") {
      log("account_stopped_by_metaapi", {
        accountId: row.id,
        wasStatus: row.status,
        secondsSinceStart: row.deployedAt ? Math.round((now.getTime() - row.deployedAt.getTime()) / 1000) : null,
        hint: "MetaApi stops accounts when its balance runs out. Check MetaApi's billing page.",
      });
    }

    // Another tab's check may have changed the account meanwhile (stopped it after its first
    // connection, say); this reading is then out of date and isn't saved.
    if (!(await saveStatus(row, update))) return { status: row.status };
    if (update.status !== row.status || update.figuresAt) showChange();
    return { status: update.status ?? row.status };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_refresh_error", error, { accountId });
    return null;
  }
}

type AccountUpdate = Partial<typeof schema.tradingAccounts.$inferInsert>;

/** Saves the change only if the row still has the status it was read with; false if it didn't. */
async function saveStatus(row: AccountRow, update: AccountUpdate): Promise<boolean> {
  const saved = await db()
    .update(schema.tradingAccounts)
    .set(update)
    .where(and(eq(schema.tradingAccounts.id, row.id), eq(schema.tradingAccounts.status, row.status)))
    .returning({ id: schema.tradingAccounts.id });
  return saved.length > 0;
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
    if (!takeToken(`connect:${userId}`, CONNECT_ATTEMPTS, CONNECT_WINDOW_MS)) {
      return { ok: false, message: "Too many attempts. Try again in 10 minutes." };
    }

    try {
      await deployAccount(row.metaapiAccountId);
    } catch (error) {
      unstable_rethrow(error);
      if (!(error instanceof MetaApiError) || error.status >= 500) {
        logError("account_restart_error", error, { accountId: row.id });
        return { ok: false, message: "Trill couldn't reach MetaApi. Try again in a minute." };
      }
      logError("account_restart_refused", error, { accountId: row.id, ...trillRefusedHint(error) });
      if (refusedTrill(error.status)) return { ok: false, message: TRILL_REFUSED };
      if (error.status === 404) {
        await saveStatus(row, { statusReason: REASON.gone });
        showChange();
        return { ok: false, message: REASON.gone };
      }
      if (errorCode(error.body) === "E_AUTH") {
        // The password changed at the broker. Starting it again would only repeat the refusal,
        // which MetaApi charges for (PRD §16); the account page has no Try again for this status.
        await saveStatus(row, { status: "auth_failed", statusReason: null });
        showChange();
        return { ok: false, message: "Your broker no longer accepts this account's password." };
      }
      return { ok: false, message: connectFailure(error.status, error.body, error.retryAfterSec).message };
    }

    await saveStatus(row, { status: "connecting", statusReason: null, deployedAt: new Date(), keepDeployedUntil: null });
    await audit(userId, "account.restart", row);
    log("account_restarted", { accountId: row.id, metaapiAccountId: row.metaapiAccountId, previousReason: row.statusReason });
    showChange();
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_restart_error", error, { accountId });
    return { ok: false, message: "Something went wrong starting the account. Try again." };
  }
}

/** Starts per trader: a few charts in a row reuse the running accounts; this stops a loop. */
const SIGNAL_STARTS = 4;
const SIGNAL_START_WINDOW_MS = 10 * 60_000;

/**
 * The trader has begun a signal (picked a chart): idle accounts start now, so they are online by
 * the time the levels are checked (PRD §6.2, §16). Plans that connect on demand only; each start
 * costs $0.08 plus running time, so none happens once the plan's signals are used up, and the
 * accounts are stopped again IDLE_DISCONNECT_HOURS later (lib/app-data/accountUpkeep.ts).
 * Accounts already running are kept up for that long too.
 */
export async function startAccountsForSignal(): Promise<{ started: number }> {
  const { userId } = await auth();
  if (!userId || !hasDatabase() || !hasMetaApi()) return { started: 0 };
  try {
    const user = await ensureUser(userId);
    const plan = PLANS[user.plan];
    if (plan.connection !== "on-demand") return { started: 0 };
    const now = new Date();
    const limit = plan.limits.signals;
    if (limit !== "unlimited" && (await signalsSince(userId, signalPeriodStart(plan.limits.signalPeriod, now))) >= limit) {
      return { started: 0 };
    }

    const keepUntil = new Date(now.getTime() + IDLE_DISCONNECT_HOURS * 3_600_000);
    const rows = (await accountRows(userId)).filter((row) => row.enabled && row.metaapiAccountId);
    const running = rows.filter((row) => row.status === "online" || row.status === "connecting");
    if (running.length > 0) {
      await db()
        .update(schema.tradingAccounts)
        .set({ keepDeployedUntil: keepUntil })
        .where(inArray(schema.tradingAccounts.id, running.map((row) => row.id)));
    }

    const idle = rows.filter((row) => row.status === "idle");
    if (idle.length === 0 || !takeToken(`signal-start:${userId}`, SIGNAL_STARTS, SIGNAL_START_WINDOW_MS)) return { started: 0 };
    let started = 0;
    for (const row of idle) {
      try {
        await deployAccount(row.metaapiAccountId as string);
      } catch (error) {
        unstable_rethrow(error);
        logError("account_signal_start_error", error, { accountId: row.id });
        continue;
      }
      if (await saveStatus(row, { status: "connecting", statusReason: null, deployedAt: now, keepDeployedUntil: keepUntil })) {
        started++;
        await audit(userId, "account.start_for_signal", row);
        log("account_started_for_signal", { accountId: row.id, metaapiAccountId: row.metaapiAccountId });
      }
    }
    if (started > 0) showChange();
    return { started };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_signal_start_error", error);
    return { started: 0 };
  }
}

/**
 * Removes the account from MetaApi, then from Trill (PRD §6.2): MetaApi first, so a failure
 * never leaves a running account that Trill no longer shows. Its history stays, under its name.
 */
export async function deleteAccount(accountId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { userId } = await auth();
  if (!userId) return { ok: false, message: "Your session has ended. Log in again to delete this account." };
  if (!hasDatabase() || !hasMetaApi()) return { ok: false, message: "Deleting accounts needs the database and MetaApi." };
  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) return { ok: false, message: "That account is already gone." };

    // An interrupted adding has no ID yet: remove whatever MetaApi made from it so far.
    // TODO(worker): a periodic sweep removes MetaApi accounts whose name carries a Trill row ID
    // that no longer exists, for a request MetaApi finishes after its row was deleted.
    const metaIds = row.metaapiAccountId ? [row.metaapiAccountId] : await unclaimedMetaApiIds(row);
    for (const id of metaIds) await removeAccount(id);

    const database = db();
    await database.batch([
      database.delete(schema.tradingAccounts).where(eq(schema.tradingAccounts.id, row.id)),
      database.insert(schema.auditLog).values({
        userId,
        action: "account.delete",
        entity: "trading_account",
        entityId: row.id,
        before: { label: row.label, login: row.login, server: row.server, platform: row.platform },
        ip: await clientIp(),
      }),
    ]);
    log("account_deleted", { accountId: row.id, metaapiAccountIds: metaIds });
    showChange();
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    logError("account_delete_error", error, { accountId });
    return { ok: false, message: "Couldn't remove it from MetaApi. Try again in a minute." };
  }
}
