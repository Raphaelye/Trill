import { auth } from "@clerk/nextjs/server";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { hasDatabase } from "@/lib/db";
import { accountRows, isAccountId, toAccountView } from "./accounts";
import { PLANS } from "@/lib/domain/plans";
import { trialState } from "@/lib/domain/trial";
import { signalViews, signalView } from "./signals";
import { ensureUser } from "./users";
import {
  DRAFT_SAMPLES,
  buildSampleData,
  sampleMarket,
  sampleOutcome,
  type DraftSample,
  type OutcomeSample,
  type SampleScenario,
} from "./sample";
import { signalPeriodStart, tradableSymbols } from "./derive";
import type { JournalData } from "./journal";
import { journalTrades } from "./journalData";
import { sampleJournalTrades, type JournalSample } from "./journalSample";
import type { AccountView, AppData, ConfirmData, SignalView } from "./types";

/**
 * The seam between the signed-in screens and their data. With a database, accounts are the
 * trader's own (connected through MetaApi) and signals are the ones Execute saved. Without
 * one, and whenever a page asks for a sample (`?sample=…`), everything is sample data
 * (lib/app-data/sample.ts) so the designed states stay reachable.
 *
 * Why `"use cache: private"`: with Partial Prefetching, a route that reads headers (Clerk's
 * `auth.protect()` does) gets a per-session App Shell rendered at prefetch time, where a bare
 * `new Date()` throws "unstable value while prerendering". `await connection()` instead would
 * need a `<Suspense>` inside every page, because (app)/loading.tsx sits above the layout all
 * (app) routes share and so doesn't cover client navigations between them. A private cache may
 * read the clock and the session, runs at request time and is never stored server-side. The
 * default profile's 5-min client `stale` time is what keeps the result in the App Shell; Next
 * requires at least 5 min. Server actions that change accounts call `refresh()`, which drops it.
 */
export async function getAppData(sample: SampleScenario | null = null): Promise<AppData> {
  "use cache: private";
  const now = new Date();
  if (sample || !hasDatabase()) return buildSampleData(now, sample ?? "returning");
  const { userId } = await auth();
  if (!userId) return buildSampleData(now, "new");
  const [user, rows, signals] = await Promise.all([ensureUser(userId), accountRows(userId), signalViews(userId)]);
  const accounts = rows.map(toAccountView);
  // Counted from the latest signals: no plan allows more in a period than this list holds.
  const periodStart = signalPeriodStart(PLANS[user.plan].limits.signalPeriod, now);
  const signalsUsed = periodStart
    ? signals.filter((s) => new Date(s.signal.createdAt) >= periodStart).length
    : signals.length;
  return {
    now,
    accounts,
    signals,
    plan: {
      planId: user.plan,
      signalsUsed,
      accountsUsed: accounts.length,
      trial: trialState(user.plan, user.trialStartedAt, now),
    },
  };
}

export async function getAccount(
  accountId: string,
): Promise<{ data: AppData; view: AccountView } | null> {
  // Sample accounts ("ftmo") only exist without a database; real ones are UUIDs.
  if (hasDatabase() && !isAccountId(accountId)) return null;
  const data = await getAppData();
  const view = data.accounts.find((a) => a.account.id === accountId);
  return view ? { data, view } : null;
}

/**
 * One signal for its page. `live` is true for a saved signal, whose orders the page can retry and
 * watch; `outcome` previews a sample signal's results (`?sample=live`) from the sample data.
 *
 * A saved signal is read at request time, not from getAppData's private cache: the page polls
 * while orders are on their way, and each refresh must show the database as it is now.
 */
export async function getSignal(
  signalId: string,
  outcome: OutcomeSample | null = null,
): Promise<{ now: Date; view: SignalView; live: boolean } | null> {
  if (outcome || !hasDatabase()) {
    const data = await getAppData(outcome ? "returning" : null);
    const view = data.signals.find((s) => s.signal.id === signalId);
    if (!view) return null;
    return { now: data.now, view: outcome ? sampleOutcome(view, outcome) : view, live: false };
  }
  await connection();
  const { userId } = await auth();
  if (!userId) return null;
  const view = await signalView(userId, signalId);
  return view ? { now: new Date(), view, live: true } : null;
}

/**
 * Trade analytics (Premium, History › Analytics): the trader's closed and open trades, with the
 * app data around them for the plan and the account names. `live` is false for a `?sample=`
 * journal, or with no database, whose notes stay in the page.
 *
 * The trades are read at request time, after getAppData's private cache: a note saved a moment
 * ago, or a trade that has just closed, must show. Dates are shown in the server's time zone,
 * on the server and in the browser alike, as everywhere else in the app.
 */
export async function getJournal(
  sample: JournalSample | null,
): Promise<{ data: AppData; journal: JournalData; live: boolean }> {
  const data = await getAppData(sample ? "returning" : null);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const accounts = data.accounts.map((a) => ({
    id: a.account.id,
    label: a.account.label,
    isDemo: a.isDemo,
    riskPct: a.account.risk.riskPct,
  }));
  if (sample || !hasDatabase()) {
    const trades = sampleJournalTrades(data.now, sample ?? "busy");
    return { data, journal: { now: data.now.toISOString(), timeZone, accounts, trades }, live: false };
  }
  await connection();
  const { userId } = await auth();
  const now = new Date();
  const trades = userId ? await journalTrades(userId, now) : [];
  return { data, journal: { now: now.toISOString(), timeZone, accounts, trades }, live: true };
}

/**
 * What the confirmation screen sizes orders with: the accounts, the plan and the symbols they
 * trade. The trader's own accounts are `live`: the screen reads each one's figures, spec and quote
 * from its broker while it is open (readConfirmMarket), and idle ones were started when the chart
 * was picked (startAccountsForSignal). A `?sample=` draft, or no database, uses the sample data.
 */
export async function getConfirmData(sample: DraftSample | null): Promise<ConfirmData> {
  const data = await getAppData(sample ? "returning" : null);
  if (sample || !hasDatabase()) {
    const market = sampleMarket(sample);
    return { accounts: data.accounts, plan: data.plan, symbols: tradableSymbols(data.accounts, market), live: false, market };
  }
  return { accounts: data.accounts, plan: data.plan, symbols: tradableSymbols(data.accounts), live: true, market: {} };
}

/**
 * Whether the signed-in trader has paused all execution (PRD §6.11). Read once per page load by
 * the app shell and streamed to the controls that show it. Without a database (sample mode) the
 * switch is local to the page, as before.
 *
 * Always read at request time (`connection()`), never kept in a prerendered shell: a kill switch
 * shown from a stale copy is worse than one that takes a moment to appear. Next's own control-flow
 * errors are rethrown, not swallowed by the catch, or the shell would bake in "on".
 *
 * A failed read shows execution as on rather than breaking every page: the worker that places
 * orders reads the switch itself at run time, and can't run without the database either.
 */
export async function getExecutionPaused(): Promise<boolean> {
  if (!hasDatabase()) return false;
  try {
    await connection();
    const { userId } = await auth();
    if (!userId) return false;
    return (await ensureUser(userId)).executionPaused;
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ event: "execution_state_read_error", message: String(error).slice(0, 300) }));
    return false;
  }
}

/**
 * Symbols the signed-in trader's accounts trade, for the chart reader to pick from: mapped ones
 * and the brokers' own, as last read from MetaApi. Plain (not a private cache) because a route
 * handler calls it.
 */
export async function getTradableSymbols(): Promise<string[]> {
  const { userId } = await auth();
  if (!hasDatabase() || !userId) {
    return tradableSymbols(buildSampleData(new Date(), "returning").accounts, sampleMarket(null));
  }
  return tradableSymbols((await accountRows(userId)).map(toAccountView));
}

/**
 * Symbols the symbol map editor suggests: every symbol the trader's brokers offer, in Trill's
 * names. The sample market's without a database.
 */
export function getMarketSymbols(accounts: readonly AccountView[]): string[] {
  if (!hasDatabase()) return Object.keys(sampleMarket(null)).sort();
  return tradableSymbols(accounts);
}

/** `?sample=new` previews a first visit, `trial` and `ended` a free trial, any other the full sample data. */
export function scenarioFrom(param: string | string[] | undefined): SampleScenario | null {
  if (param === undefined) return null;
  return param === "new" || param === "trial" || param === "ended" ? param : "returning";
}

/** `?sample=read` (and the other draft samples) on the confirmation screen. */
export function draftSampleFrom(param: string | string[] | undefined): DraftSample | null {
  return DRAFT_SAMPLES.find((kind) => kind === param) ?? null;
}

/** `?sample=live`, `failed` or `none` on a signal's page. */
export function outcomeSampleFrom(param: string | string[] | undefined): OutcomeSample | null {
  return param === "live" || param === "failed" || param === "none" ? param : null;
}
