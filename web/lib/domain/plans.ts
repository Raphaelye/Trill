/**
 * Subscription plans (PRD §20.5). These are product facts the server will enforce
 * (skip reason SUBSCRIPTION_LIMIT, signal rate limits); marketing copy about them lives in
 * components/marketing/pricing/pricingConfig.ts.
 */
export type PlanId = "free" | "pro" | "premium";
export type PlanLimit = number | "unlimited";
export type SignalPeriod = "week" | "month" | null;
export type PlanFeature = "core" | "executionAnalytics";

export interface Plan {
  name: string;
  /** USD per month. null = not set yet ("Prices to be set during build"). */
  monthlyPrice: number | null;
  limits: { accounts: PlanLimit; signals: PlanLimit; signalPeriod: SignalPeriod };
  features: readonly PlanFeature[];
}

export const PLAN_IDS: readonly PlanId[] = ["free", "pro", "premium"];

export const PLANS: Record<PlanId, Plan> = {
  free: {
    name: "Free",
    monthlyPrice: 0,
    limits: { accounts: 2, signals: 3, signalPeriod: "week" },
    features: ["core"],
  },
  pro: {
    name: "Pro",
    monthlyPrice: null,
    limits: { accounts: 10, signals: 20, signalPeriod: "week" },
    features: ["core", "executionAnalytics"],
  },
  premium: {
    name: "Premium",
    monthlyPrice: null,
    limits: { accounts: "unlimited", signals: "unlimited", signalPeriod: null },
    features: ["core", "executionAnalytics"],
  },
};

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}
