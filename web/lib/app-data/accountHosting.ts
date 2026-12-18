import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { ConnectionStatus } from "@/lib/domain/accounts";
import { shouldRun } from "@/lib/domain/hosting";
import { PLANS } from "@/lib/domain/plans";
import {
  MetaApiError,
  deployAccount,
  findAccounts,
  removeAccount,
  undeployAccount,
  type AccountState,
} from "@/lib/metaapi/api";
import { CONNECT_TIMEOUT_MS, REASON, decideStatus, errorCode, refusedTrill } from "@/lib/metaapi/status";
import { readAccountInformation, readSymbols } from "@/lib/metaapi/trading";
import { accountRows, type AccountRow } from "./accounts";
import { rememberAccount, startTrial, trialAccountExpired, trialEnded } from "./trial";
import type { UserRow } from "./users";

/**
 * Starting, checking and stopping accounts on MetaApi, for the trader's own actions
 * (accountActions.ts) and for the server's regular check (accountUpkeep.ts) alike. When an account
 * should run is decided in lib/domain/hosting.ts.
 *
 * Nothing here checks who is asking, or refreshes a page: callers do.
 *
 * Money (PRD §16): a start costs $0.08, running $0.013 an hour. So Trill's record always changes
 * first and MetaApi second. If a stop then gets lost, the regular check sees an account running that
 * Trill has as stopped, and stops it again.
 */

export function log(event: string, fields: Record<string, unknown>) {
  console.info(JSON.stringify({ event, ...fields }));
}

export function logError(event: string, error: unknown, fields: Record<string, unknown> = {}) {
  const detail =
    error instanceof MetaApiError
      ? { status: error.status, error: error.body?.error, code: error.body?.details, message: error.body?.message }
      : { message: String(error).slice(0, 300) };
  console.error(JSON.stringify({ event, ...fields, ...detail }));
}

/** For the server log when MetaApi refuses Trill itself: where to look. */
export function trillRefusedHint(error: unknown): Record<string, string> {
  return error instanceof MetaApiError && refusedTrill(error.status)
    ? { hint: "Check METAAPI_TOKEN and the balance on MetaApi's billing page." }
    : {};
}

/** Whether this account should be running now, by its trader's plan and last use. */
export function isWanted(
  row: Pick<AccountRow, "enabled" | "keepDeployedUntil">,
  user: Pick<UserRow, "plan" | "lastActiveAt" | "trialStartedAt">,
  now: Date,
): boolean {
  return shouldRun({
    connection: PLANS[user.plan].connection,
    enabled: row.enabled,
    trialEnded: trialEnded(user, now),
    keepDeployedUntil: row.keepDeployedUntil,
    lastActiveAt: user.lastActiveAt,
    now,
  });
}

type AccountUpdate = Partial<typeof schema.tradingAccounts.$inferInsert>;

/**
 * Saves the change only if the row still has the status it was read with; false if it didn't.
 * `unlessSignal` also leaves the row alone when a signal has asked for the account meanwhile, so
 * nothing stops it just as the trader starts using it.
 */
export async function saveStatus(row: AccountRow, update: AccountUpdate, { unlessSignal = false } = {}): Promise<boolean> {
  const { id, status, keepDeployedUntil } = schema.tradingAccounts;
  const sameSignal = row.keepDeployedUntil ? eq(keepDeployedUntil, row.keepDeployedUntil) : isNull(keepDeployedUntil);
  const saved = await db()
    .update(schema.tradingAccounts)
    .set(update)
    .where(and(eq(id, row.id), eq(status, row.status), unlessSignal ? sameSignal : undefined))
    .returning({ id });
  return saved.length > 0;
}

/**
 * Starts the account on MetaApi, or restarts it with `command` redeployAccount. False when something else changed it first (another tab, the
 * regular check): only one of them starts it, so only one start is paid for. Throws when MetaApi
 * refuses or doesn't answer, with the account's record as it was.
 */
export async function startAccount(
  row: AccountRow,
  now: Date,
  extra: AccountUpdate = {},
  command: (metaapiAccountId: string) => Promise<void> = deployAccount,
): Promise<boolean> {
  if (!row.metaapiAccountId) return false;
  const started = { status: "connecting", statusReason: null, deployedAt: now, ...extra } as const;
  if (!(await saveStatus(row, started))) return false;
  try {
    await command(row.metaapiAccountId);
    return true;
  } catch (error) {
    const { status, statusReason, deployedAt, keepDeployedUntil, startFailures } = row;
    await saveStatus({ ...row, status: "connecting" }, { status, statusReason, deployedAt, keepDeployedUntil, startFailures });
    throw error;
  }
}

/**
 * Saves what a refused start means for the account, when it means something lasting: the broker no
 * longer takes the password, or MetaApi no longer has the account. Null for anything that may pass.
 */
export async function saveStartRefusal(row: AccountRow, error: unknown): Promise<"auth" | "gone" | null> {
  if (!(error instanceof MetaApiError)) return null;
  if (error.status === 404) {
    await saveStatus(row, { status: "offline", statusReason: REASON.gone });
    return "gone";
  }
  if (errorCode(error.body) === "E_AUTH") {
    // The password changed at the broker. Starting it again would only repeat the refusal, which
    // MetaApi charges for (PRD §16).
    await saveStatus(row, { status: "auth_failed", statusReason: null });
    return "auth";
  }
  return null;
}

/** Starts this trader's idle accounts that should be running now. Returns how many it started. */
export async function startDueAccounts(user: UserRow, now: Date): Promise<number> {
  const due = (await accountRows(user.id)).filter((row) => row.status === "idle" && isWanted(row, user, now));
  let started = 0;
  for (const row of due) {
    try {
      if (!(await startAccount(row, now))) continue;
      started++;
      log("account_started", { accountId: row.id, metaapiAccountId: row.metaapiAccountId, why: "trader is back" });
    } catch (error) {
      logError("account_start_error", error, { accountId: row.id, ...trillRefusedHint(error) });
      await saveStartRefusal(row, error);
    }
  }
  return started;
}

/** Tells MetaApi to stop an account Trill already has as stopped. The regular check repeats a lost one. */
async function undeploy(row: AccountRow): Promise<void> {
  if (!row.metaapiAccountId) return;
  await undeployAccount(row.metaapiAccountId).catch((error: unknown) =>
    logError("account_stop_error", error, { accountId: row.id }),
  );
}

/** Stops an account that has no reason to run. False when a signal asked for it meanwhile. */
export async function stopAccount(row: AccountRow): Promise<boolean> {
  // An account that couldn't connect stays offline, or refused, with its reason.
  const idle = row.status === "online" || row.statusReason === REASON.lostBroker;
  const update: AccountUpdate = idle ? { status: "idle", statusReason: null, keepDeployedUntil: null } : { keepDeployedUntil: null };
  if (!(await saveStatus(row, update, { unlessSignal: true }))) return false;
  await undeploy(row);
  return true;
}

/**
 * Removes the account from MetaApi, then from Trill (PRD §6.2): MetaApi first, so a failure never
 * leaves an account MetaApi bills for that Trill no longer shows. Its history stays, under its name.
 */
export async function removeForGood(row: AccountRow, action: "account.delete" | "account.trial_expired", ip: string | null): Promise<void> {
  // An interrupted adding has no ID yet: remove whatever MetaApi made from it so far.
  // TODO(worker): a periodic sweep removes MetaApi accounts whose name carries a Trill row ID
  // that no longer exists, for a request MetaApi finishes after its row was deleted.
  const metaIds = row.metaapiAccountId ? [row.metaapiAccountId] : await unclaimedMetaApiIds(row);
  for (const id of metaIds) await removeAccount(id);

  const database = db();
  await database.batch([
    database.delete(schema.tradingAccounts).where(eq(schema.tradingAccounts.id, row.id)),
    database.insert(schema.auditLog).values({
      userId: row.userId,
      action,
      entity: "trading_account",
      entityId: row.id,
      before: { label: row.label, login: row.login, server: row.server, platform: row.platform },
      ip,
    }),
  ]);
  log("account_deleted", { accountId: row.id, metaapiAccountIds: metaIds, action });
}

/**
 * Removes a free trial's account that has gone unused too long (trialAccountExpired). This can't be
 * undone without the trader's password, so it reads their plan and the account again first: they may
 * have paid, or tried the account again, a moment ago.
 */
export async function removeExpiredTrialAccount(row: AccountRow, now: Date): Promise<boolean> {
  const { plan, trialStartedAt } = schema.users;
  const { status, createdAt, connectedAt } = schema.tradingAccounts;
  const [latest] = await db()
    .select({ user: { plan, trialStartedAt }, account: { status, createdAt, connectedAt } })
    .from(schema.tradingAccounts)
    .innerJoin(schema.users, eq(schema.users.id, schema.tradingAccounts.userId))
    .where(eq(schema.tradingAccounts.id, row.id))
    .limit(1);
  if (!latest || !trialAccountExpired(latest.user, latest.account, now)) return false;
  await removeForGood(row, "account.trial_expired", null);
  return true;
}

export interface Settled {
  status: ConnectionStatus;
  /** Something a page shows was saved. */
  changed: boolean;
}

/** Starts whose missing figures were logged already, so a check every few seconds logs them once. */
const figuresMissing = new Set<string>();

/**
 * Saves how an account is doing, from what MetaApi says (`state`, null when it has no such
 * account). On first reaching the broker it reads the figures, the broker's name and its symbols,
 * logs how long the connection took, and stops the account again if it was started only to see that
 * it works (`wanted` false).
 */
export async function settleAccount(
  row: AccountRow,
  state: AccountState | null,
  wanted: boolean,
  now: Date,
): Promise<Settled> {
  const asItWas: Settled = { status: row.status, changed: false };
  if (!row.metaapiAccountId) return asItWas;
  if (!state) {
    const saved = await saveStatus(row, { status: "offline", statusReason: REASON.gone });
    return { status: "offline", changed: saved && row.statusReason !== REASON.gone };
  }

  let decision = decideStatus({
    state: state.state,
    connectionStatus: state.connectionStatus,
    current: { status: row.status, deployedAt: row.deployedAt, connectedAt: row.connectedAt },
    now,
  });
  const secondsSinceStart = row.deployedAt ? Math.round((now.getTime() - row.deployedAt.getTime()) / 1000) : null;
  const region = state.region ?? row.region;
  const update: AccountUpdate = {};
  if (region && region !== row.region) update.region = region;

  if (decision.status === "online" && region) {
    const target = { metaapiAccountId: row.metaapiAccountId, region };
    const info = await readAccountInformation(target).catch((error: unknown) => {
      logError("account_information_error", error, { accountId: row.id });
      return null;
    });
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
    } else if (decision.justConnected) {
      // Connected, but its terminal hasn't the figures yet: still "connecting", within the same limit.
      const start = `${row.id}:${row.deployedAt?.getTime()}`;
      if (!figuresMissing.has(start)) {
        figuresMissing.add(start);
        log("account_figures_pending", { accountId: row.id, secondsSinceStart });
      }
      if (secondsSinceStart === null || secondsSinceStart * 1000 <= CONNECT_TIMEOUT_MS) return asItWas;
      decision = { status: "offline", reason: REASON.notStarted, justConnected: false, undeploy: true };
    }
    if (decision.justConnected) {
      // Before the connection is saved: cut off in between, it happens again, and no trial is missed.
      await startTrial(row.userId, now);
      log("account_connected", { accountId: row.id, secondsToConnect: secondsSinceStart, region, isDemo: info?.isDemo });
      // The broker's symbol names, so unmapped symbols resolve while the account is idle.
      const symbols = await readSymbols(target).catch((error: unknown) => {
        logError("account_symbols_error", error, { accountId: row.id });
        return [];
      });
      if (symbols.length > 0) Object.assign(update, { brokerSymbols: symbols, brokerSymbolsAt: now });
      Object.assign(update, { connectedAt: now, startFailures: 0 });
    }
  }

  const stopAgain = decision.justConnected && !wanted;
  update.status = stopAgain ? "idle" : decision.status;
  // decideStatus gives no reason when it leaves an account as it was; the saved one still holds.
  update.statusReason = decision.reason ?? (update.status === row.status ? row.statusReason : null);
  if (decision.reason === REASON.notStarted && row.status === "connecting") update.startFailures = row.startFailures + 1;

  // Another check may have changed the account meanwhile; this reading is then out of date.
  if (!(await saveStatus(row, update, { unlessSignal: stopAgain }))) return asItWas;

  if (stopAgain || decision.undeploy) await undeploy(row);
  if (decision.undeploy) {
    log("account_connect_timeout", {
      accountId: row.id,
      state: state.state,
      connectionStatus: state.connectionStatus,
      failuresInARow: update.startFailures ?? row.startFailures,
      ...(state.connectionStatus === "DISCONNECTED"
        ? { hint: "Never left DISCONNECTED: MetaApi's terminal didn't start, or its first broker login didn't finish." }
        : {}),
    });
  }
  if (decision.reason === REASON.stopped && row.status !== "offline") {
    log("account_stopped_by_metaapi", {
      accountId: row.id,
      wasStatus: row.status,
      secondsSinceStart,
      hint: "MetaApi stops accounts when its balance runs out. Check MetaApi's billing page.",
    });
  }
  return {
    status: update.status,
    changed: update.status !== row.status || update.statusReason !== row.statusReason || update.figuresAt != null,
  };
}

/**
 * A row whose adding was interrupted (MetaApi answered "still checking" and the trader left) is
 * looked for on MetaApi from a minute on, and dropped after 15 minutes without a match.
 * MetaApi finishes such a request on its own; dropping the row sooner could leave an account
 * MetaApi bills for that Trill no longer shows.
 */
const UNFINISHED_LOOK_AFTER_MS = 60_000;
const UNFINISHED_SEARCH_EVERY_MS = 30_000;
const UNFINISHED_GIVE_UP_MS = 15 * 60_000;

/** When this server last searched MetaApi for each unfinished row, to search at most twice a minute. */
const lastSearch = new Map<string, number>();

/** Links an unfinished row once MetaApi shows its account, and drops it when nothing turns up. */
export async function settleUnfinished(row: AccountRow): Promise<"waiting" | "linked" | "dropped"> {
  const age = Date.now() - row.createdAt.getTime();
  const searched = lastSearch.get(row.id) ?? 0;
  if (age < UNFINISHED_LOOK_AFTER_MS || Date.now() - searched < UNFINISHED_SEARCH_EVERY_MS) return "waiting";
  lastSearch.set(row.id, Date.now());
  if (await adopt(row)) {
    lastSearch.delete(row.id);
    return "linked";
  }
  if (age < UNFINISHED_GIVE_UP_MS) return "waiting";
  lastSearch.delete(row.id);
  await db()
    .delete(schema.tradingAccounts)
    .where(and(eq(schema.tradingAccounts.id, row.id), isNull(schema.tradingAccounts.metaapiAccountId)));
  log("account_unfinished_removed", { accountId: row.id, ageMinutes: Math.round(age / 60_000) });
  return "dropped";
}

/** Links a row to the MetaApi account its interrupted adding made, if MetaApi has one. */
export async function adopt(row: AccountRow): Promise<boolean> {
  const ids = await unclaimedMetaApiIds(row);
  if (ids.length === 0) return false;
  await db()
    .update(schema.tradingAccounts)
    .set({ metaapiAccountId: ids[0], status: "connecting", deployedAt: new Date(), statusReason: null, keepDeployedUntil: null })
    .where(eq(schema.tradingAccounts.id, row.id));
  await rememberAccount(row.userId, row);
  log("account_adopted", { accountId: row.id, metaapiAccountId: ids[0] });
  return true;
}

/** MetaApi accounts with this row's login and server that no Trill row points at yet. */
export async function unclaimedMetaApiIds(row: AccountRow): Promise<string[]> {
  const ids = await findAccounts(row.login, row.server);
  if (ids.length === 0) return [];
  const claimed = await db()
    .select({ id: schema.tradingAccounts.metaapiAccountId })
    .from(schema.tradingAccounts)
    .where(inArray(schema.tradingAccounts.metaapiAccountId, ids));
  const taken = new Set(claimed.map((c) => c.id));
  return ids.filter((id) => !taken.has(id));
}
