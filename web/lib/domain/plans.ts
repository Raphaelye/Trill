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
export type PlanId = "free" | "pro" | "premium";
export type PlanLimit = number | "unlimited";
export type SignalPeriod = "day" | "week" | "month" | null;
export type PlanFeature = "core" | "executionAnalytics";
export type BillingInterval = "month" | "year";

/**
 * - on-demand: accounts start on MetaApi when the user begins a signal and stop after
 *   IDLE_DISCONNECT_HOURS without one, so we pay only while they trade. At most one start
 *   per allowed signal, which keeps the cost bounded by the signal limit.
 * - always-on: accounts stay deployed, so Execute never waits for a connection.
 */
export type AccountConnection = "on-demand" | "always-on";

export interface Plan {
  name: string;
  /**
   * USD per connected account per month, billed monthly. 0 = free.
   * null = not set yet (the pricing section shows "Pricing coming soon").
   */
  pricePerAccount: number | null;
  limits: { accounts: PlanLimit; signals: PlanLimit; signalPeriod: SignalPeriod };
  connection: AccountConnection;
  features: readonly PlanFeature[];
}

export const PLAN_IDS: readonly PlanId[] = ["free", "pro", "premium"];

/** The plan someone signs up on when they didn't pick one (e.g. the nav's "Get started"). */
export const DEFAULT_PLAN_ID: PlanId = "free";

/** Yearly billing charges this many months for twelve ("2 months free"). */
export const MONTHS_CHARGED_PER_YEAR = 10;

/**
 * Starting an account costs as much as running it for 6 hours (MetaApi's deployment fee), so an
 * on-demand account stays up for that long after the user's last signal: a signal sooner than
 * that is cheaper on the running account than on a fresh start.
 */
export const IDLE_DISCONNECT_HOURS = 6;

export const PLANS: Record<PlanId, Plan> = {
  free: {
    name: "Free",
    pricePerAccount: 0,
    limits: { accounts: 1, signals: 3, signalPeriod: "week" },
    connection: "on-demand",
    features: ["core"],
  },
  pro: {
    name: "Pro",
    pricePerAccount: 19,
    limits: { accounts: 10, signals: 20, signalPeriod: "week" },
    connection: "on-demand",
    features: ["core", "executionAnalytics"],
  },
  premium: {
    name: "Premium",
    pricePerAccount: 49,
    // A fair-use cap rather than "unlimited": every signal is a paid screenshot read.
    limits: { accounts: "unlimited", signals: 10, signalPeriod: "day" },
    connection: "always-on",
    features: ["core", "executionAnalytics"],
  },
};

/** What one connected account costs on this plan for the interval, or null if not set yet. */
export function pricePerAccountFor(plan: Plan, interval: BillingInterval): number | null {
  if (plan.pricePerAccount === null) return null;
  return interval === "year" ? plan.pricePerAccount * MONTHS_CHARGED_PER_YEAR : plan.pricePerAccount;
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}
