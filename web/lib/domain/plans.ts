/**
 * Subscription plans (PRD §20.5). These are product facts the server will enforce
 * (skip reason SUBSCRIPTION_LIMIT, signal rate limits); marketing copy about them lives in
 * components/marketing/pricing/pricingConfig.ts.
 *
 * Paid plans are priced per connected account because MetaApi, the largest cost, bills per
 * account (PRD §16). MetaApi's rates are in planEconomics.ts; run `npm run check:pricing`
 * after changing anything here or there.
 *
 * This file has no runtime imports, so scripts/check-plan-margins.mjs can load it with plain Node.
 */
export type PlanId = "trial" | "pro" | "premium";
export type PlanLimit = number | "unlimited";
/** "trial": the allowance is for the whole trial. */
export type SignalPeriod = "day" | "week" | "month" | "trial" | null;
/** Execution history is core, on every plan. Trade analytics, the trader's journal of results, is Premium's. */
export type PlanFeature = "core" | "tradeAnalytics";
export type BillingInterval = "month" | "year";

/**
 * When accounts run on MetaApi (the rule itself: shouldRun in hosting.ts).
 * - trading-week: they run while the markets are open, and stop at weekends and after
 *   UNUSED_STOP_DAYS without use.
 * - always-on: they stay deployed, weekends too (crypto).
 */
export type AccountConnection = "trading-week" | "always-on";

export interface Plan {
  name: string;
  /**
   * USD per connected account per month, billed monthly. 0 = the free trial.
   * null = not set yet (the pricing section shows "Pricing coming soon").
   */
  pricePerAccount: number | null;
  limits: { accounts: PlanLimit; signals: PlanLimit; signalPeriod: SignalPeriod };
  connection: AccountConnection;
  features: readonly PlanFeature[];
}

export const PLAN_IDS: readonly PlanId[] = ["trial", "pro", "premium"];

/** Everyone starts here, whichever plan they picked on the pricing section. */
export const DEFAULT_PLAN_ID: PlanId = "trial";

/** Yearly billing charges this many months for twelve ("2 months free"). */
export const MONTHS_CHARGED_PER_YEAR = 10;

/**
 * Starting an account costs as much as running it for 6 hours (MetaApi's deployment fee), so an
 * account started for a signal stays up for that long after it: a signal sooner than that is
 * cheaper on the running account than on a fresh start. While markets are open accounts run
 * anyway, so this only matters at weekends.
 */
export const IDLE_DISCONNECT_HOURS = 6;

export const PLANS: Record<PlanId, Plan> = {
  // Everything in Pro on one account, for TRIAL_DAYS (trial.ts).
  trial: {
    name: "Free trial",
    pricePerAccount: 0,
    limits: { accounts: 1, signals: 20, signalPeriod: "trial" },
    connection: "trading-week",
    features: ["core"],
  },
  pro: {
    name: "Pro",
    pricePerAccount: 19,
    limits: { accounts: 10, signals: 20, signalPeriod: "week" },
    connection: "trading-week",
    features: ["core"],
  },
  premium: {
    name: "Premium",
    pricePerAccount: 49,
    // A fair-use cap rather than "unlimited": every signal is a paid screenshot read.
    limits: { accounts: "unlimited", signals: 10, signalPeriod: "day" },
    connection: "always-on",
    features: ["core", "tradeAnalytics"],
  },
};

/** What one connected account costs on this plan for the interval, or null if not set yet. */
export function pricePerAccountFor(plan: Plan, interval: BillingInterval): number | null {
  if (plan.pricePerAccount === null) return null;
  return interval === "year" ? plan.pricePerAccount * MONTHS_CHARGED_PER_YEAR : plan.pricePerAccount;
}

/** Whether the plan includes a feature: the server checks this, not only the screen. */
export function hasFeature(planId: PlanId, feature: PlanFeature): boolean {
  return PLANS[planId].features.includes(feature);
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}
