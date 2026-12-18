import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, hasDatabase, schema } from "@/lib/db";
import { hasMetaApi, listAccountStates, readAccount, type AccountState } from "@/lib/metaapi/api";
import {
  isWanted,
  log,
  logError,
  removeExpiredTrialAccount,
  saveStartRefusal,
  settleAccount,
  settleUnfinished,
  startAccount,
  stopAccount,
  trillRefusedHint,
} from "./accountHosting";
import type { AccountRow } from "./accounts";
import { recordTrades } from "./tradeRecorder";
import { trialAccountExpired } from "./trial";
import { upkeepStep } from "./upkeepStep";
import type { UserRow } from "./users";

/**
 * The server's regular look at every account on MetaApi, whether or not anyone has Trill open
 * (PRD §16). It starts accounts before the markets open and stops them when they close, when their
 * trader has been away or when a free trial ends, and removes a trial's account two weeks after
 * that, or two weeks after it was added if it never connected. It finishes a connection whose page was closed, retries a start that hung, and notices when
 * MetaApi or the broker dropped an account. What it does with each is upkeepStep.ts. Last, it
 * reads back how Trill's orders ended at the broker (tradeRecorder.ts).
 *
 * One free MetaApi request covers every account's state. Each online account's figures are read as
 * well, so the balance on its card is minutes old at most.
 *
 * Runs inside the server (instrumentation.ts). TODO(worker): a scheduled job once Trill runs on
 * hosting where the server process doesn't stay up. Nothing starts or stops while it is down.
 */

const EVERY_MS = 5 * 60_000;
/** While an account is connecting: soon enough to time it, and to stop it once it has been checked. */
const EVERY_WHILE_CONNECTING_MS = 20_000;
/** Accounts handled at once. */
const AT_ONCE = 5;

type Trader = Pick<UserRow, "plan" | "lastActiveAt" | "trialStartedAt">;

/** Looks after every account once. `connecting` is true while one needs another look soon. */
export async function runUpkeep(now = new Date()): Promise<{ connecting: boolean }> {
  if (!hasDatabase() || !hasMetaApi()) return { connecting: false };
  const rows = await db()
    .select({
      account: schema.tradingAccounts,
      trader: {
        plan: schema.users.plan,
        lastActiveAt: schema.users.lastActiveAt,
        trialStartedAt: schema.users.trialStartedAt,
      },
    })
    .from(schema.tradingAccounts)
    .innerJoin(schema.users, eq(schema.users.id, schema.tradingAccounts.userId));
  if (rows.length === 0) return { connecting: false };

  const [states, orders] = await Promise.all([
    listAccountStates(),
    db()
      .selectDistinct({ accountId: schema.executions.accountId })
      .from(schema.executions)
      .where(inArray(schema.executions.status, ["queued", "placing", "delayed"])),
  ]);
  const busy = new Set(orders.map((o) => o.accountId));

  let connecting = false;
  for (let i = 0; i < rows.length; i += AT_ONCE) {
    const results = await Promise.all(
      rows.slice(i, i + AT_ONCE).map(({ account, trader }) =>
        lookAfter(account, trader, states, busy.has(account.id), now).catch((error: unknown) => {
          logError("account_upkeep_error", error, { accountId: account.id, ...trillRefusedHint(error) });
          return account.status === "connecting";
        }),
      ),
    );
    connecting ||= results.some(Boolean);
  }
  // Then how Trill's orders on the accounts now online have ended, for trade analytics.
  await recordTrades(now).catch((error: unknown) => logError("trade_record_error", error, trillRefusedHint(error)));
  return { connecting };
}

/** Does what one account needs. True while it is connecting. */
async function lookAfter(
  row: AccountRow,
  trader: Trader,
  states: ReadonlyMap<string, AccountState>,
  busy: boolean,
  now: Date,
): Promise<boolean> {
  if (!row.metaapiAccountId) return (await settleUnfinished(row)) !== "dropped";

  // Missing from the list isn't proof that it's gone: it may have been added a moment ago.
  const state = states.get(row.metaapiAccountId) ?? (await readAccount(row.metaapiAccountId));
  const wanted = isWanted(row, trader, now);
  const step = upkeepStep({ ...row, state: state?.state ?? null, wanted, expired: trialAccountExpired(trader, row, now), busy, now });

  switch (step) {
    case "none":
      return false;
    case "check":
      return (await settleAccount(row, state, wanted, now)).status === "connecting";
    case "stop":
      if (await stopAccount(row)) log("account_stopped", { accountId: row.id, wasStatus: row.status });
      return false;
    case "remove":
      await removeExpiredTrialAccount(row, now);
      return false;
    case "start":
      try {
        if (!(await startAccount(row, now))) return false;
      } catch (error) {
        logError("account_start_error", error, { accountId: row.id, ...trillRefusedHint(error) });
        await saveStartRefusal(row, error);
        return false;
      }
      log("account_started", { accountId: row.id, metaapiAccountId: row.metaapiAccountId, why: "upkeep", failuresSoFar: row.startFailures });
      return true;
  }
}

interface Timer {
  handle: ReturnType<typeof setTimeout> | null;
  dueAt: number;
  running: boolean;
}

/** On globalThis: Next loads this module separately for instrumentation.ts and for server actions. */
const holder = globalThis as unknown as { __trillUpkeepTimer?: Timer & { tick: () => Promise<void> } };

function schedule(ms: number): void {
  const timer = holder.__trillUpkeepTimer;
  if (!timer) return;
  const dueAt = Date.now() + ms;
  if (timer.handle && timer.dueAt <= dueAt) return;
  if (timer.handle) clearTimeout(timer.handle);
  timer.dueAt = dueAt;
  timer.handle = setTimeout(() => void timer.tick(), ms);
  timer.handle.unref?.();
}

async function tick(): Promise<void> {
  const timer = holder.__trillUpkeepTimer;
  if (!timer) return;
  timer.handle = null;
  // The run in progress schedules the next one when it ends.
  if (timer.running) return;
  timer.running = true;
  let connecting = false;
  try {
    ({ connecting } = await runUpkeep());
  } catch (error) {
    logError("upkeep_error", error, trillRefusedHint(error));
  } finally {
    timer.running = false;
    schedule(connecting ? EVERY_WHILE_CONNECTING_MS : EVERY_MS);
  }
}

/** Starts the regular check, once per server process (module reloads in development included). */
export function startAccountUpkeep(): void {
  if (holder.__trillUpkeepTimer) return;
  holder.__trillUpkeepTimer = { handle: null, dueAt: 0, running: false, tick };
  void tick();
}

/** An account was just started or changed: look again soon, not at the next 5-minute check. */
export function nudgeUpkeep(): void {
  schedule(EVERY_WHILE_CONNECTING_MS);
}
