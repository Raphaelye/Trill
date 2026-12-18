#!/usr/bin/env node
/**
 * Does every plan still cover what its heavy customer costs us?
 *
 *   npm run check:pricing
 *
 * Reads prices and limits from lib/domain/plans.ts and the cost assumptions from
 * lib/domain/planEconomics.ts, prints one row per plan and billing interval, and exits with
 * code 1 when a paid plan's margin falls below the floor or a free trial costs more than its budget.
 * Node 24 runs the .ts files directly by stripping their types.
 */
import { MONTHS_CHARGED_PER_YEAR, PLAN_IDS, PLANS } from "../lib/domain/plans.ts";
import { WARM_UP_HOURS, WEEKEND_HOURS } from "../lib/domain/hosting.ts";
import { COST_ASSUMPTIONS, HEAVY_USE, checkPlan, checkTrial } from "../lib/domain/planEconomics.ts";
import { TRIAL_DAYS } from "../lib/domain/trial.ts";

const rules = {
  monthsChargedPerYear: MONTHS_CHARGED_PER_YEAR,
  trialDays: TRIAL_DAYS,
  weekendStoppedHours: WEEKEND_HOURS - WARM_UP_HOURS,
};

const usd = (value) => `$${value.toFixed(2)}`;
const percent = (value) => (Number.isNaN(value) ? "-" : `${Math.round(value * 100)}%`);

const rows = [];
for (const id of PLAN_IDS) {
  const plan = PLANS[id];
  const intervals = id === "trial" ? ["once"] : ["month", "year"];
  for (const interval of intervals) {
    const check = interval === "once" ? checkTrial(plan, rules) : checkPlan(plan, interval, rules);
    rows.push({
      plan: plan.name,
      billing: interval === "once" ? `${TRIAL_DAYS} days` : `${interval}ly`,
      revenue: usd(check.revenue),
      metaapi: usd(check.metaapi),
      parsing: usd(check.parsing),
      "card fees": usd(check.paymentFees),
      margin: percent(check.margin),
      result: check.ok ? "ok" : "FAIL",
      note: check.note ?? "",
    });
  }
}

console.log(
  `One heavy customer, one account: paid plans per month (${HEAVY_USE.tradingDaysPerMonth} trading days), ` +
    `the free trial once and all in. Signals at the plan limit.`,
);
const rate = (value) => `$${value.toFixed(4)}`;
console.log(
  `MetaApi ${rate(COST_ASSUMPTIONS.metaapiDeployedUsdPerHour)}/h deployed + ` +
    `${rate(COST_ASSUMPTIONS.metaapiPerDeploymentUsd)} per deployment, ` +
    `${rate(COST_ASSUMPTIONS.metaapiUndeployedUsdPerHour)}/h idle; ` +
    `${usd(COST_ASSUMPTIONS.parseUsdPerSignal)} per screenshot, ` +
    `card fees ${COST_ASSUMPTIONS.paymentFeeRate * 100}% + ${usd(COST_ASSUMPTIONS.paymentFeeFixedUsd)}. ` +
    `Floor: ${HEAVY_USE.minGrossMargin * 100}% margin, a trial under ${usd(HEAVY_USE.maxTrialUsd)}.`,
);
console.table(rows);
console.log(
  `Not in the paid rows: ${usd(COST_ASSUMPTIONS.metaapiAddAccountUsd)} once for each new account added ` +
    `to MetaApi. The trial's row includes one; each swap to another account costs that again.`,
);

if (rows.some((row) => row.result === "FAIL")) {
  console.error("A plan doesn't cover its cost. Change its price or limits in lib/domain/plans.ts.");
  process.exit(1);
}
