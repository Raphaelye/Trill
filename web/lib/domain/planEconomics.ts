import type { BillingInterval, Plan } from "./plans";

/**
 * What a heavy customer on each plan costs us, and whether the plan's price still leaves a
 * margin. `npm run check:pricing` runs this against PLANS; run it after changing a price,
 * a limit or an assumption below.
 *
 * Type-only imports, so plain Node can load this file (see scripts/check-plan-margins.mjs).
 */

/** Every figure is an assumption. Replace each one as the real number arrives. */
export const COST_ASSUMPTIONS = {
  /**
   * MetaApi, USD for one account deployed for a whole month. PLACEHOLDER (2026-11-26):
   * MetaApi doesn't publish the rate; read the real one from your MetaApi billing page.
   */
  metaapiAccountMonthUsd: 20,
  /** MetaApi bills at least this many hours every time an account starts (MetaApi docs FAQ). */
  metaapiMinimumHoursPerStart: 6,
  /**
   * Reading the chart for one signal. Measured 2026-12-01 on gpt-6.2-sol (lib/chart-reader/read.ts):
   * $0.003–0.005 a read at OpenAI's standard prices; doubled to cover a replaced image or a retry.
   */
  parseUsdPerSignal: 0.01,
  /** Card fees per charge. Conservative until the payment provider is chosen. */
  paymentFeeRate: 0.05,
  paymentFeeFixedUsd: 0.5,
} as const;

/** The heavy customer every plan is checked against. */
export const HEAVY_USE = {
  tradingDaysPerMonth: 22,
  /** Separate trading sessions a day (London and New York, say); each restarts idle accounts. */
  sessionsPerDay: 2,
  /** Smallest acceptable gross margin after MetaApi, screenshot reading and card fees. */
  minGrossMargin: 0.3,
  /** Most one free customer may cost us in a month. */
  maxFreeCustomerUsd: 3,
} as const;

/** Product rules from plans.ts, passed in so this file needs no runtime import. */
export interface PricingRules {
  monthsChargedPerYear: number;
  idleDisconnectHours: number;
}

/** Monthly figures, USD, for one heavy customer with one connected account. */
export interface PlanCheck {
  interval: BillingInterval;
  revenue: number;
  metaapi: number;
  parsing: number;
  paymentFees: number;
  /** Share of revenue left after costs. NaN for a free plan. */
  margin: number;
  ok: boolean;
  /** Why the check failed, or a note when it was skipped. */
  note?: string;
}

const HOURS_PER_MONTH = 730;
const WEEKS_PER_MONTH = 52 / 12;

function signalsPerMonth(plan: Plan): number {
  const { signals, signalPeriod } = plan.limits;
  if (signals === "unlimited") return Infinity;
  if (signalPeriod === "day") return signals * HEAVY_USE.tradingDaysPerMonth;
  if (signalPeriod === "week") return signals * WEEKS_PER_MONTH;
  return signals;
}

function metaapiPerAccount(plan: Plan, signals: number, rules: PricingRules): number {
  const { metaapiAccountMonthUsd, metaapiMinimumHoursPerStart } = COST_ASSUMPTIONS;
  if (plan.connection === "always-on") return metaapiAccountMonthUsd;
  // On-demand: at most one start per session, and never more starts than allowed signals.
  const starts = Math.min(HEAVY_USE.sessionsPerDay * HEAVY_USE.tradingDaysPerMonth, signals);
  const hoursPerStart = Math.max(metaapiMinimumHoursPerStart, rules.idleDisconnectHours);
  const hours = Math.min(starts * hoursPerStart, HOURS_PER_MONTH);
  return (hours / HOURS_PER_MONTH) * metaapiAccountMonthUsd;
}

/**
 * Checks one plan for one billing interval. One connected account is the worst case:
 * screenshot reading and the fixed card fee are per customer, so more accounts only spread them.
 */
export function checkPlan(plan: Plan, interval: BillingInterval, rules: PricingRules): PlanCheck {
  const signals = signalsPerMonth(plan);
  const metaapi = metaapiPerAccount(plan, signals, rules);
  const parsing = signals * COST_ASSUMPTIONS.parseUsdPerSignal;
  const base = { interval, metaapi, parsing };

  if (!Number.isFinite(parsing)) {
    return {
      ...base, revenue: 0, paymentFees: 0, margin: NaN, ok: false,
      note: "Unlimited signals can't be costed. Give the plan a fair-use limit.",
    };
  }
  if (plan.pricePerAccount === null) {
    return { ...base, revenue: 0, paymentFees: 0, margin: NaN, ok: true, note: "Price not set yet." };
  }
  if (plan.pricePerAccount === 0) {
    const cost = metaapi + parsing;
    const ok = cost <= HEAVY_USE.maxFreeCustomerUsd;
    return {
      ...base, revenue: 0, paymentFees: 0, margin: NaN, ok,
      note: ok ? undefined : `Costs more than the $${HEAVY_USE.maxFreeCustomerUsd} free budget.`,
    };
  }

  const chargesPerMonth = interval === "year" ? 1 / 12 : 1;
  const revenue =
    interval === "year"
      ? (plan.pricePerAccount * rules.monthsChargedPerYear) / 12
      : plan.pricePerAccount;
  const paymentFees =
    revenue * COST_ASSUMPTIONS.paymentFeeRate + COST_ASSUMPTIONS.paymentFeeFixedUsd * chargesPerMonth;
  const margin = (revenue - metaapi - parsing - paymentFees) / revenue;
  const ok = margin >= HEAVY_USE.minGrossMargin;
  return {
    ...base, revenue, paymentFees, margin, ok,
    note: ok ? undefined : `Margin below the ${HEAVY_USE.minGrossMargin * 100}% floor.`,
  };
}
