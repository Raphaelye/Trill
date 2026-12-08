#!/usr/bin/env node
/**
 * Does every plan still cover what its heavy customer costs us?
 *
 *   npm run check:pricing
 *
 * Reads prices and limits from lib/domain/plans.ts and the cost assumptions from
 * lib/domain/planEconomics.ts, prints one row per plan and billing interval, and exits with
 * code 1 when a paid plan's margin falls below the floor or Free costs more than its budget.
 * Node 24 runs the .ts files directly by stripping their types.
 */
import {
  IDLE_DISCONNECT_HOURS,
  MONTHS_CHARGED_PER_YEAR,
  PLAN_IDS,
  PLANS,
} from "../lib/domain/plans.ts";
import { COST_ASSUMPTIONS, HEAVY_USE, checkPlan } from "../lib/domain/planEconomics.ts";

const rules = {
  monthsChargedPerYear: MONTHS_CHARGED_PER_YEAR,
  idleDisconnectHours: IDLE_DISCONNECT_HOURS,
};

const usd = (value) => `$${value.toFixed(2)}`;
const percent = (value) => (Number.isNaN(value) ? "-" : `${Math.round(value * 100)}%`);

const rows = [];
for (const id of PLAN_IDS) {
  const plan = PLANS[id];
  const intervals = plan.pricePerAccount ? ["month", "year"] : ["month"];
  for (const interval of intervals) {
    const check = checkPlan(plan, interval, rules);
    rows.push({
      plan: plan.name,
      billing: plan.pricePerAccount ? `${interval}ly` : "-",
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
  `One heavy customer, one account, per month: ${HEAVY_USE.sessionsPerDay} sessions a day, ` +
    `${HEAVY_USE.tradingDaysPerMonth} trading days, signals at the plan limit.`,
);
const rate = (value) => `$${value.toFixed(4)}`;
console.log(
  `MetaApi ${rate(COST_ASSUMPTIONS.metaapiDeployedUsdPerHour)}/h deployed + ` +
    `${rate(COST_ASSUMPTIONS.metaapiPerDeploymentUsd)} per deployment, ` +
    `${rate(COST_ASSUMPTIONS.metaapiUndeployedUsdPerHour)}/h idle; ` +
    `${usd(COST_ASSUMPTIONS.parseUsdPerSignal)} per screenshot, ` +
    `card fees ${COST_ASSUMPTIONS.paymentFeeRate * 100}% + ${usd(COST_ASSUMPTIONS.paymentFeeFixedUsd)}. ` +
    `Floor: ${HEAVY_USE.minGrossMargin * 100}% margin, Free under ${usd(HEAVY_USE.maxFreeCustomerUsd)}.`,
);
console.table(rows);
console.log(
  `Not in the table: ${usd(COST_ASSUMPTIONS.metaapiAddAccountUsd)} once for each new account ` +
    `added to MetaApi, so a new customer's first month costs that much more.`,
);

if (rows.some((row) => row.result === "FAIL")) {
  console.error("A plan doesn't cover its cost. Change its price or limits in lib/domain/plans.ts.");
  process.exit(1);
}
