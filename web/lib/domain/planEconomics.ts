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
  /*
   * MetaApi, read from the MetaApi billing page on 2026-12-03: cloud-g2 (MetaApi's default,
   * cheaper than cloud-g1), High reliability, the only option cloud-g2 offers (MetaApi support).
   *
   * MetaApi support quoted lower prices the same day, excluding VAT: $0.012/h deployed, $0.072
   * per deployment, $0.00105/h undeployed, $2.10 per add. The billing page is 1.25% higher on
   * every line and 5% more on hosting and deployments, so these keep the billing page's figures.
   *
   * The MetaApi API itself is free; its requests spend rate-limit credits, not money.
   * CopyFactory, MetaStats and the risk-management API are extras Trill doesn't use.
   */
  /** One account deployed (running), per hour. */
  metaapiDeployedUsdPerHour: 0.0127575,
  /** Charged every time an account is deployed, on top of the hours it runs (MetaApi support). */
  metaapiPerDeploymentUsd: 0.076545,
  /** One account added to MetaApi but not deployed, per hour. Idle accounts still cost this. */
  metaapiUndeployedUsdPerHour: 0.001063125,
  /**
   * Adding an account (a platform, server and login) to MetaApi, charged once a month at most
   * however often the same account is added. A one-off for each new account, so the monthly
   * check leaves it out and the script prints it separately.
   */
  metaapiAddAccountUsd: 2.12625,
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
  /** Smallest acceptable gross margin after MetaApi, screenshot reading and card fees. */
  minGrossMargin: 0.3,
  /** Most one free trial may cost us, all in. */
  maxTrialUsd: 5,
} as const;

/** Product rules from plans.ts, passed in so this file needs no runtime import. */
export interface PricingRules {
  monthsChargedPerYear: number;
  trialDays: number;
  /** Hours a week that trading-week accounts are stopped (hosting.ts). */
  weekendStoppedHours: number;
}

/** Monthly figures, USD, for one heavy customer with one connected account. */
export interface PlanCheck {
  interval: BillingInterval;
  revenue: number;
  metaapi: number;
  parsing: number;
  paymentFees: number;
  /** Share of revenue left after costs. NaN for the free trial. */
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

function hostingUsd(hours: number, starts: number, idleHours: number): number {
  const {
    metaapiDeployedUsdPerHour, metaapiPerDeploymentUsd, metaapiUndeployedUsdPerHour,
  } = COST_ASSUMPTIONS;
  return hours * metaapiDeployedUsdPerHour + starts * metaapiPerDeploymentUsd + idleHours * metaapiUndeployedUsdPerHour;
}

/** One account's MetaApi hosting for a month: hours deployed, deployments, hours idle. */
function metaapiPerAccount(plan: Plan, rules: PricingRules): number {
  let starts: number;
  let hours: number;
  switch (plan.connection) {
    case "always-on":
      starts = 1;
      hours = HOURS_PER_MONTH;
      break;
    case "trading-week":
      // Every week of the month, as someone who uses Trill daily gets: one start on Sunday.
      starts = WEEKS_PER_MONTH;
      hours = HOURS_PER_MONTH - WEEKS_PER_MONTH * rules.weekendStoppedHours;
      break;
  }
  return hostingUsd(hours, starts, HOURS_PER_MONTH - hours);
}

/**
 * One whole free trial, once: adding the account, running it through the trial's market hours (with
 * a weekend in it, so two starts) and reading every chart it allows. Nobody pays for it, so it only
 * has to stay within its budget. Each swap to another account adds metaapiAddAccountUsd.
 */
export function checkTrial(plan: Plan, rules: PricingRules): PlanCheck {
  const idle = rules.weekendStoppedHours;
  const metaapi = COST_ASSUMPTIONS.metaapiAddAccountUsd + hostingUsd(rules.trialDays * 24 - idle, 2, idle);
  const parsing = Number(plan.limits.signals) * COST_ASSUMPTIONS.parseUsdPerSignal;
  const ok = metaapi + parsing <= HEAVY_USE.maxTrialUsd;
  return {
    interval: "month", revenue: 0, metaapi, parsing, paymentFees: 0, margin: NaN, ok,
    note: ok ? undefined : `Costs more than the $${HEAVY_USE.maxTrialUsd} trial budget.`,
  };
}

/**
 * Checks one paid plan for one billing interval (the trial has checkTrial). One connected account is the worst case:
 * screenshot reading and the fixed card fee are per customer, so more accounts only spread them.
 */
export function checkPlan(plan: Plan, interval: BillingInterval, rules: PricingRules): PlanCheck {
  const signals = signalsPerMonth(plan);
  const metaapi = metaapiPerAccount(plan, rules);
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
