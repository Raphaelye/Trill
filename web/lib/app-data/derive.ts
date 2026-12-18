import type { ConnectionStatus } from "@/lib/domain/accounts";
import { isInFlight, type ExecutionStatus, type OrderType } from "@/lib/domain/executions";
import { PLANS, type PlanId, type PlanLimit, type SignalPeriod } from "@/lib/domain/plans";
import type { PriceLevels } from "@/lib/domain/signals";
import { SKIP_REASONS } from "@/lib/domain/skipReasons";
import { canonicalSymbol } from "@/lib/domain/symbols";
import { TRIAL_DAYS, type TrialState } from "@/lib/domain/trial";
import { formatDayMonth } from "@/lib/format";
import type { AccountView, ExecutionView, PlanUsage, SignalView } from "./types";

/** Figures every screen computes the same way, so two cards can never disagree. */

export const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  online: "Online",
  connecting: "Connecting",
  idle: "Idle",
  offline: "Offline",
  auth_failed: "Login failed",
};

export const EXECUTION_LABEL: Record<ExecutionStatus, string> = {
  queued: "Queued",
  placing: "Placing",
  placed: "Placed",
  filled: "Filled",
  skipped: "Skipped",
  failed: "Failed",
  delayed: "Delayed",
  unconfirmed: "Unconfirmed",
};

export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  market: "Market",
  buy_limit: "Buy limit",
  buy_stop: "Buy stop",
  sell_limit: "Sell limit",
  sell_stop: "Sell stop",
};

/** Statuses whose order is at the broker or on its way there, so its risk is live. */
const AT_RISK: ReadonlySet<ExecutionStatus> = new Set([
  "queued",
  "placing",
  "placed",
  "filled",
  "delayed",
  "unconfirmed",
]);

/**
 * Symbols the trader can trade: mapped on at least one account, or offered by its broker under
 * that name or a suffixed one ("XAUUSDm" offers XAUUSD). The symbol field offers these, and the
 * chart reader picks from them. `market` (sample data) keeps only the symbols it has figures for.
 */
export function tradableSymbols(accounts: readonly AccountView[], market?: Readonly<Record<string, unknown>>): string[] {
  const symbols = new Set(
    accounts.flatMap((a) => [
      ...Object.keys(a.account.risk.symbolMap),
      ...(a.account.brokerSymbols ?? []).map(canonicalSymbol),
    ]),
  );
  return [...symbols].filter((symbol) => !market || symbol in market).sort();
}

export function stopDistance(levels: PriceLevels): number {
  return Math.abs(levels.entry - levels.stopLoss);
}

export function riskReward(levels: PriceLevels): number {
  const stop = stopDistance(levels);
  return stop === 0 ? 0 : Math.abs(levels.takeProfit - levels.entry) / stop;
}

/**
 * Money at risk across the accounts whose orders went out. Sample accounts all report in USD;
 * once accounts in other currencies exist this needs converting before it is summed.
 */
export function totalRisk(executions: readonly ExecutionView[]): number {
  return executions.reduce((sum, e) => (AT_RISK.has(e.status) ? sum + e.riskAmount : sum), 0);
}

/** The order type the signal went out as (all accounts share it; the first one is enough). */
export function signalOrderType(view: SignalView): OrderType | null {
  return (view.executions.find((e) => AT_RISK.has(e.status)) ?? view.executions[0])?.orderType ?? null;
}

const SUMMARY_ORDER: readonly ExecutionStatus[] = [
  "filled",
  "placed",
  "placing",
  "queued",
  "delayed",
  "unconfirmed",
  "failed",
  "skipped",
];

const SUMMARY_SUFFIX: Partial<Record<ExecutionStatus, string>> = {
  failed: ", retry available",
  unconfirmed: ", check broker",
};

/** "2 placed · 1 skipped", "1 placed · 1 failed, retry available". */
export function outcomeSummary(executions: readonly ExecutionView[]): string {
  const counts = new Map<ExecutionStatus, number>();
  for (const e of executions) counts.set(e.status, (counts.get(e.status) ?? 0) + 1);
  const anyRetryable = executions.some((e) => e.status === "failed" && e.retryable);
  return SUMMARY_ORDER.filter((status) => counts.has(status))
    .map((status) => {
      const label = EXECUTION_LABEL[status].toLowerCase();
      const suffix = status === "failed" && !anyRetryable ? "" : (SUMMARY_SUFFIX[status] ?? "");
      return `${counts.get(status)} ${label}${suffix}`;
    })
    .join(" · ");
}

/** Orders still on their way to the broker; the signal's page updates as they land. */
export function isInProgress(executions: readonly ExecutionView[]): boolean {
  return executions.some((e) => isInFlight(e.status));
}

/**
 * Changes whenever any order of the signal changes, so a page that is watching can tell its
 * copy is out of date without comparing every field.
 */
export function executionsStamp(executions: readonly ExecutionView[]): string {
  return executions.map((e) => `${e.id.slice(0, 8)}:${e.status}:${e.updatedAt}`).join("|");
}

/** Failures the trader can send again from the signal's page; an unconfirmed order is looked up first. */
export function canRetry(e: ExecutionView): boolean {
  return (e.status === "failed" && e.retryable) || e.status === "unconfirmed";
}

/** Nothing reached a broker and nothing is left to retry: every account was skipped. */
export function nonePlaced(executions: readonly ExecutionView[]): boolean {
  return executions.length > 0 && executions.every((e) => e.status === "skipped");
}

function count(executions: readonly ExecutionView[], status: ExecutionStatus): number {
  return executions.filter((e) => e.status === status).length;
}

/**
 * The heading of a signal's page: where its orders stand (design canvas, Results).
 * "Placing orders", "Orders placed", "1 order failed", "No orders were placed".
 */
export function outcomeTitle(executions: readonly ExecutionView[]): string {
  if (isInProgress(executions)) return "Placing orders";
  if (nonePlaced(executions)) return "No orders were placed";
  const failed = count(executions, "failed");
  if (failed > 0) return failed === 1 ? "1 order failed" : `${failed} orders failed`;
  const unconfirmed = count(executions, "unconfirmed");
  if (unconfirmed > 0) return unconfirmed === 1 ? "1 order to check" : `${unconfirmed} orders to check`;
  const sent = executions.filter((e) => AT_RISK.has(e.status));
  const allFilled = sent.every((e) => e.status === "filled");
  if (sent.length === 1) return allFilled ? "Order filled" : "Order placed";
  return allFilled ? "Orders filled" : "Orders placed";
}

/** One line under the heading about what happens next, or null when nothing needs saying. */
export function outcomeNote(executions: readonly ExecutionView[]): string | null {
  if (isInProgress(executions)) return "You can leave this page. Orders keep going and show up in History.";
  const failed = executions.filter((e) => e.status === "failed" && e.retryable).map((e) => e.accountLabel);
  if (failed.length > 0) return `Retry sends the order to ${failed.join(" and ")} only.`;
  if (executions.some((e) => e.status === "placed")) {
    return "Pending orders fill at your broker if price reaches Entry.";
  }
  return null;
}

/** Skip reasons grouped by message, for the "No orders were placed" summary (PRD §8). */
export function skipGroups(
  executions: readonly ExecutionView[],
): { message: string; action: string | null; accounts: string[] }[] {
  const groups = new Map<string, { message: string; action: string | null; accounts: string[] }>();
  for (const e of executions) {
    if (e.status !== "skipped" || !e.message) continue;
    const group = groups.get(e.message) ?? { message: e.message, action: executionAction(e), accounts: [] };
    group.accounts.push(e.accountLabel);
    groups.set(e.message, group);
  }
  return [...groups.values()];
}

/** A failed or unconfirmed order needs the trader; a skip is expected and does not. */
export function needsAttention(view: SignalView): boolean {
  return view.executions.some((e) => e.status === "failed" || e.status === "unconfirmed");
}

/** What the trader can do about one account's outcome, or null when nothing is needed. */
export function executionAction(e: ExecutionView): string | null {
  if (e.code?.kind === "skip") return SKIP_REASONS[e.code.code].action;
  if (e.status === "failed") return e.retryable ? "Retry from the signal." : null;
  if (e.status === "unconfirmed") return "Check the order on your broker's platform.";
  return null;
}

const NOTE_PRIORITY: readonly ExecutionStatus[] = ["failed", "unconfirmed", "skipped"];

/** One line under a signal row about the account that needs a look: "IC Markets Raw skipped: …". */
export function signalNote(view: SignalView): { text: string; problem: boolean } | null {
  for (const status of NOTE_PRIORITY) {
    const e = view.executions.find((x) => x.status === status);
    if (!e?.message) continue;
    const message = e.message.charAt(0).toLowerCase() + e.message.slice(1);
    const action = executionAction(e);
    return {
      text: `${e.accountLabel} ${EXECUTION_LABEL[status].toLowerCase()}: ${message}${action ? ` ${action}` : ""}`,
      problem: status !== "skipped",
    };
  }
  return null;
}

/** "4 accounts · 3 online, 1 idle". */
export function accountsSummary(accounts: readonly AccountView[]): string {
  if (accounts.length === 0) return "No accounts connected yet";
  const counts = new Map<ConnectionStatus, number>();
  for (const a of accounts) counts.set(a.account.status, (counts.get(a.account.status) ?? 0) + 1);
  const order: ConnectionStatus[] = ["online", "connecting", "idle", "offline", "auth_failed"];
  const parts = order
    .filter((status) => counts.has(status))
    .map((status) => `${counts.get(status)} ${CONNECTION_LABEL[status].toLowerCase()}`);
  const noun = accounts.length === 1 ? "account" : "accounts";
  return `${accounts.length} ${noun} · ${parts.join(", ")}`;
}

export function accountBalance(view: AccountView): number | null {
  return view.snapshot?.balance ?? view.lastKnownBalance;
}

export function atOpenTradeLimit(view: AccountView): boolean {
  return view.openTrades != null && view.openTrades >= view.account.risk.maxOpenTrades;
}

/** Today's loss against the account's daily limit, both in percent of balance. */
export function dailyLossLimitPct(view: AccountView): number | null {
  const limit = view.account.risk.maxDailyLoss;
  if (limit.unit === "percent") return limit.value;
  const balance = accountBalance(view);
  return balance ? (limit.value / balance) * 100 : null;
}

export function limitLabel(limit: PlanLimit): string {
  return limit === "unlimited" ? "unlimited" : String(limit);
}

const PERIOD_WORDS: Record<Exclude<SignalPeriod, null>, string> = {
  day: "today",
  week: "this week",
  month: "this month",
  trial: "in your trial",
};

/** "this week": the period the plan's signal allowance is for. */
export function signalPeriodWords(planId: PlanId): string {
  const period = PLANS[planId].limits.signalPeriod;
  return period ? PERIOD_WORDS[period] : "";
}

/** Shown on the confirmation screen, and the server's answer, once the allowance is gone. */
export function signalsUsedUp(planId: PlanId): string {
  const { name, limits } = PLANS[planId];
  if (planId === "trial") return `You've used all ${limits.signals} signals in your free trial. Choose a plan to send more.`;
  return `You've used all ${limits.signals} signals ${signalPeriodWords(planId)} on ${name}. Upgrade to send more.`;
}

export const TRIAL_ENDED = "Your free trial has ended. Choose a plan to keep using Trill.";

/** "Trill keeps your account and its settings until 6 Jan.": only while an ended trial has an account. */
export function trialKeptLine({ trial, accountsUsed }: PlanUsage): string | null {
  if (trial?.status !== "ended" || accountsUsed === 0) return null;
  return `Trill keeps your account and its settings until ${formatDayMonth(trial.keptUntil)}.`;
}

/** "Pro plan", "Free trial": the plan's name on its own. */
export function planLabel(planId: PlanId): string {
  return planId === "trial" ? PLANS.trial.name : `${PLANS[planId].name} plan`;
}

/** "Pro allows 10 accounts". */
export function planAllows(planId: PlanId): string {
  const { name, limits } = PLANS[planId];
  return `${planId === "trial" ? "The free trial" : name} allows ${limitLabel(limits.accounts)} ${limits.accounts === 1 ? "account" : "accounts"}`;
}

/** "6 days left": where the trial stands, for the plan card and the line under New signal. */
export function trialLine(trial: TrialState): string {
  switch (trial.status) {
    case "waiting":
      return `${TRIAL_DAYS} days, from when your first account connects`;
    case "active":
      return trial.daysLeft === 1 ? "Less than a day left" : `${trial.daysLeft} days left`;
    case "ended":
      return "Ended";
  }
}

/** Start of the plan's current signal period (weeks start on Monday). */
export function signalPeriodStart(period: SignalPeriod, now: Date): Date | null {
  // A trial comes before any other plan, so everything sent so far was sent in it.
  if (!period || period === "trial") return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "week") start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (period === "month") start.setDate(1);
  return start;
}
