import { buildSampleData, type SampleScenario } from "./sample";
import type { AccountView, AppData, SignalView } from "./types";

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
): Promise<{ data: AppData; view: SignalView } | null> {
  const data = await getAppData();
  const view = data.signals.find((s) => s.signal.id === signalId);
  return view ? { data, view } : null;
}

/** `?sample=new` previews a first visit while the data is sample data. */
export function scenarioFrom(param: string | string[] | undefined): SampleScenario {
  return param === "new" ? "new" : "returning";
}
