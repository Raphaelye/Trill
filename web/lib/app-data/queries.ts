import { auth } from "@clerk/nextjs/server";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { hasDatabase } from "@/lib/db";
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
import { tradableSymbols } from "./derive";
import type { AccountView, AppData, ConfirmData, SignalView } from "./types";

/**
 * The seam between the signed-in screens and their data. Today every function answers from
 * sample data (lib/app-data/sample.ts). When the backend exists, each becomes a real query for
 * the signed-in user and the pages stay as they are.
 *
 * Why `"use cache: private"`: with Partial Prefetching, a route that reads headers (Clerk's
 * `auth.protect()` does) gets a per-session App Shell rendered at prefetch time, where a bare
 * `new Date()` throws "unstable value while prerendering". `await connection()` instead would
 * need a `<Suspense>` inside every page, because (app)/loading.tsx sits above the layout all
 * (app) routes share and so doesn't cover client navigations between them. A private cache may
 * read the clock and stays per-session (never stored server-side). The default profile's 5-min
 * client `stale` time is what keeps the result in the App Shell; Next requires at least 5 min.
 */
export async function getAppData(scenario: SampleScenario = "returning"): Promise<AppData> {
  "use cache: private";
  return buildSampleData(new Date(), scenario);
}

export async function getAccount(
  accountId: string,
): Promise<{ data: AppData; view: AccountView } | null> {
  const data = await getAppData();
  const view = data.accounts.find((a) => a.account.id === accountId);
  return view ? { data, view } : null;
}

export async function getSignal(
  signalId: string,
  outcome: OutcomeSample | null = null,
): Promise<{ data: AppData; view: SignalView } | null> {
  const data = await getAppData();
  const view = data.signals.find((s) => s.signal.id === signalId);
  if (!view) return null;
  return { data, view: outcome ? sampleOutcome(view, outcome) : view };
}

/**
 * What the confirmation screen sizes orders with: the accounts, the plan, and each symbol's spec
 * and quote. TODO(backend): specs and quotes come from MetaApi per account; idle accounts are
 * started here, when the trader begins a signal (PRD §16).
 */
export async function getConfirmData(sample: DraftSample | null): Promise<ConfirmData> {
  const data = await getAppData();
  return { accounts: data.accounts, plan: data.plan, market: sampleMarket(sample) };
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
 * Symbols the signed-in trader's accounts trade, for the chart reader to pick from. Plain (not
 * a private cache) because a route handler calls it. TODO(backend): the user's accounts.
 */
export async function getTradableSymbols(): Promise<string[]> {
  return tradableSymbols(buildSampleData(new Date(), "returning").accounts, sampleMarket(null));
}

/** `?sample=new` previews a first visit while the data is sample data. */
export function scenarioFrom(param: string | string[] | undefined): SampleScenario {
  return param === "new" ? "new" : "returning";
}

/** `?sample=read` (and the other draft samples) on the confirmation screen. */
export function draftSampleFrom(param: string | string[] | undefined): DraftSample | null {
  return DRAFT_SAMPLES.find((kind) => kind === param) ?? null;
}

/** `?sample=live`, `failed` or `none` on a signal's page. */
export function outcomeSampleFrom(param: string | string[] | undefined): OutcomeSample | null {
  return param === "live" || param === "failed" || param === "none" ? param : null;
}
