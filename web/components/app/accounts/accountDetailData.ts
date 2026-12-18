import type { ConnectionStatus, RiskSettings } from "@/lib/domain/accounts";
import type { Direction } from "@/lib/domain/direction";
import type { ExecutionStatus } from "@/lib/domain/executions";
import {
  ORDER_TYPE_LABEL,
  atOpenTradeLimit,
  accountBalance,
  dailyLossLimitPct,
  CONNECTION_LABEL,
} from "@/lib/app-data/derive";
import type { AccountView, AppData } from "@/lib/app-data/types";
import { trialAccountKeptUntil, type TrialState } from "@/lib/domain/trial";
import { formatDayMonth, formatLots, formatMoney, formatPercent, formatWhen } from "@/lib/format";
import {
  dailyLossAdvice,
  minRiskRewardAdvice,
  openTradesAdvice,
  riskAdvice,
  type AdviceContext,
} from "@/lib/app-data/accountSettings";
import { REASON } from "@/lib/metaapi/status";
import { signalHref } from "@/lib/routes";
import { PLATFORM_LABEL, accountMeta, idleNote } from "./AccountViews";

/** Everything the account page shows, formatted on the server for the client tabs. */
export interface AccountDetailData {
  id: string;
  label: string;
  /** "MT5 · 0.5% risk · FTMO-Server3" */
  meta: string;
  /** "MT5 · Online", for the actions sheet header (Risk settings sits right under it). */
  sheetMeta: string;
  status: ConnectionStatus;
  isDemo: boolean;
  /** Why it is idle and when it starts again; null when it isn't, or is disabled (which says so itself). */
  idleNote: string | null;
  figures: { label: string; value: string }[];
  openTrades: string;
  atLimit: boolean;
  dailyLoss: string;
  dailyLossValue: number;
  dailyLossMax: number | null;
  recent: {
    id: string;
    href: string;
    symbol: string;
    direction: Direction;
    order: string;
    status: ExecutionStatus;
    when: string;
  }[];
  /**
   * The Risk tab's rows; `key` is the setting its editor changes (none for drift tolerance yet),
   * `advice` the warning when the value is outside Trill's recommendation.
   */
  risk: { key: RiskRowKey | null; label: string; value: string; advice: string | null }[];
  riskSummary: string;
  symbols: { ours: string; broker: string }[];
  /** The values the editors start from. */
  settings: RiskSettings;
  /** Disabled accounts are never offered for signals. */
  enabled: boolean;
  /** "" until the account has reached its broker once. */
  currency: string;
  /** Last known balance, which turns a daily loss amount into a share of the balance; null until known. */
  balance: number | null;
  /** Symbols to offer in the symbol map editor: ones with market data, and ones mapped on other accounts. */
  symbolSuggestions: string[];
  /** A line under the figures while the account is connecting or can't be reached. */
  statusNote: { text: string; problem: boolean } | null;
  /** Offline, and MetaApi still has it: "Try again" starts it without the password. */
  canRetry: boolean;
  /** MetaApi has it, so a new password can be given to it. */
  canReconnect: boolean;
  /** A changed password is, or may be, why it can't be reached: the note offers to enter the new one. */
  offerPassword: boolean;
}

export type RiskRowKey = "riskPct" | "maxDailyLoss" | "maxOpenTrades" | "minRiskReward" | "maxLot" | "allowedSymbols";

const RECENT_ON_ACCOUNT = 3;

/** The broker can be reached by others but not by this account, which a changed password explains. */
const MAYBE_PASSWORD: readonly (string | null)[] = [REASON.timedOut, REASON.lostBroker];

function statusNote(view: AccountView, trial: TrialState | null): AccountDetailData["statusNote"] {
  const keptUntil = trialAccountKeptUntil(trial, view.neverConnectedSince);
  const removal = keptUntil ? ` Trill removes it after ${formatDayMonth(keptUntil)} unless it ${trial?.status === "ended" ? "is on a paid plan" : "connects"}.` : "";
  const passwordHint = MAYBE_PASSWORD.includes(view.statusReason) ? " If you changed the account's password, enter the new one." : "";
  switch (view.account.status) {
    case "connecting":
      return {
        text: view.account.metaapiAccountId
          ? "Connecting to your broker through MetaApi. This page updates when it's done."
          : "MetaApi is still checking this login with your broker. This page updates when it's done.",
        problem: false,
      };
    case "offline":
      return { text: `${view.statusReason ?? "Trill can't reach this account right now."}${passwordHint}${removal}`, problem: true };
    case "auth_failed":
      return {
        text: `${view.statusReason ?? "Your broker stopped accepting this account's password. Enter the new one to reconnect it."}${removal}`,
        problem: true,
      };
    default:
      return null;
  }
}

export function toAccountDetail(view: AccountView, data: AppData, marketSymbols: readonly string[] = []): AccountDetailData {
  const { account, snapshot } = view;
  const money = (amount: number | null | undefined) =>
    amount == null || !view.currency ? "—" : formatMoney(amount, view.currency);
  const limitPct = dailyLossLimitPct(view);
  const r = account.risk;
  const balance = accountBalance(view);
  const context: AdviceContext = { riskPct: r.riskPct, maxDailyLoss: r.maxDailyLoss, balance };

  const recent = data.signals
    .flatMap((s) => {
      const e = s.executions.find((x) => x.accountId === account.id);
      if (!e) return [];
      const order =
        e.status === "skipped" ? (e.message ?? "Skipped") : `${ORDER_TYPE_LABEL[e.orderType]} · ${formatLots(e.lotSize)} lots`;
      return [
        {
          id: s.signal.id,
          href: signalHref(s.signal.id),
          symbol: s.signal.symbol,
          direction: s.signal.direction,
          order,
          status: e.status,
          when: formatWhen(new Date(s.signal.createdAt), data.now),
        },
      ];
    })
    .slice(0, RECENT_ON_ACCOUNT);

  const dailyLimit =
    r.maxDailyLoss.unit === "percent"
      ? formatPercent(r.maxDailyLoss.value, 2)
      : view.currency
        ? formatMoney(r.maxDailyLoss.value, view.currency, 0)
        : String(r.maxDailyLoss.value);

  const canReconnect =
    Boolean(account.metaapiAccountId) && view.statusReason !== REASON.gone && data.plan.trial?.status !== "ended";

  return {
    id: account.id,
    label: account.label,
    meta: `${accountMeta(account)} · ${account.server}`,
    sheetMeta: `${PLATFORM_LABEL[account.platform]} · ${CONNECTION_LABEL[account.status]}`,
    status: account.status,
    isDemo: view.isDemo,
    idleNote: account.status === "idle" && account.enabled ? idleNote(data.plan) : null,
    figures: [
      { label: "Balance", value: money(accountBalance(view)) },
      { label: "Equity", value: money(snapshot?.equity) },
      { label: "Free margin", value: money(snapshot?.freeMargin) },
      { label: "Currency", value: view.currency || "—" },
    ],
    openTrades: `${view.openTrades ?? "—"} of ${r.maxOpenTrades}`,
    atLimit: atOpenTradeLimit(view),
    dailyLoss: `${view.dailyLossPct == null ? "—" : formatPercent(view.dailyLossPct)}${limitPct != null ? ` of ${formatPercent(limitPct, 2)}` : ""}`,
    dailyLossValue: view.dailyLossPct ?? 0,
    dailyLossMax: view.dailyLossPct == null ? null : limitPct,
    statusNote: statusNote(view, data.plan.trial),
    canRetry: account.status === "offline" && Boolean(account.metaapiAccountId) && view.statusReason !== REASON.gone,
    canReconnect,
    offerPassword:
      canReconnect &&
      (account.status === "auth_failed" || (account.status === "offline" && MAYBE_PASSWORD.includes(view.statusReason))),
    recent,
    risk: [
      { key: "riskPct", label: "Risk per trade", value: formatPercent(r.riskPct, 2), advice: riskAdvice(r.riskPct, context) },
      { key: "maxDailyLoss", label: "Max daily loss", value: dailyLimit, advice: dailyLossAdvice(r.maxDailyLoss, context) },
      {
        key: "maxOpenTrades",
        label: "Max open trades",
        value: String(r.maxOpenTrades),
        advice: openTradesAdvice(r.maxOpenTrades, context),
      },
      {
        key: "minRiskReward",
        label: "Minimum R:R",
        value: settingRatio(r.minRiskReward),
        advice: minRiskRewardAdvice(r.minRiskReward),
      },
      { key: "maxLot", label: "Max lot size", value: r.maxLot == null ? "No cap" : formatLots(r.maxLot), advice: null },
      { key: "allowedSymbols", label: "Allowed symbols", value: allowedSummary(r.allowedSymbols), advice: null },
      {
        key: null,
        label: "Price drift tolerance",
        value: Object.keys(r.driftTolerance).length === 0 ? "Default" : "Custom",
        advice: null,
      },
    ],
    riskSummary: `${formatPercent(r.riskPct, 2)} per trade, ${dailyLimit} daily loss`,
    symbols: Object.entries(r.symbolMap).map(([ours, broker]) => ({ ours, broker })),
    settings: r,
    enabled: account.enabled,
    currency: view.currency,
    balance,
    symbolSuggestions: [
      ...new Set([...marketSymbols, ...data.accounts.flatMap((a) => Object.keys(a.account.risk.symbolMap))]),
    ].sort(),
  };
}

/** A minimum R:R as set: 1 → "1.0", 1.5 → "1.5", 1.25 → "1.25". */
function settingRatio(ratio: number): string {
  return ratio.toFixed(2).replace(/(\.\d)0$/, "$1");
}

/** "All", "XAUUSD", "XAUUSD, EURUSD", "XAUUSD, EURUSD +3" */
function allowedSummary(symbols: readonly string[]): string {
  if (symbols.length === 0) return "All";
  if (symbols.length <= 2) return symbols.join(", ");
  return `${symbols.slice(0, 2).join(", ")} +${symbols.length - 2}`;
}
