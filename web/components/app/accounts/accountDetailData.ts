import type { ConnectionStatus } from "@/lib/domain/accounts";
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
import { formatLots, formatMoney, formatPercent, formatWhen } from "@/lib/format";
import { signalHref } from "@/lib/routes";
import { PLATFORM_LABEL, accountMeta } from "./AccountViews";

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
  idle: boolean;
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
  risk: { label: string; value: string }[];
  riskSummary: string;
  symbols: { ours: string; broker: string }[];
}

const RECENT_ON_ACCOUNT = 3;

export function toAccountDetail(view: AccountView, data: AppData): AccountDetailData {
  const { account, snapshot } = view;
  const money = (amount: number | null | undefined) =>
    amount == null ? "—" : formatMoney(amount, view.currency);
  const limitPct = dailyLossLimitPct(view);
  const r = account.risk;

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
      ? formatPercent(r.maxDailyLoss.value)
      : formatMoney(r.maxDailyLoss.value, view.currency, 0);

  return {
    id: account.id,
    label: account.label,
    meta: `${accountMeta(account)} · ${account.server}`,
    sheetMeta: `${PLATFORM_LABEL[account.platform]} · ${CONNECTION_LABEL[account.status]}`,
    status: account.status,
    isDemo: view.isDemo,
    idle: account.status === "idle",
    figures: [
      { label: "Balance", value: money(accountBalance(view)) },
      { label: "Equity", value: money(snapshot?.equity) },
      { label: "Free margin", value: money(snapshot?.freeMargin) },
      { label: "Currency", value: view.currency },
    ],
    openTrades: `${view.openTrades} of ${r.maxOpenTrades}`,
    atLimit: atOpenTradeLimit(view),
    dailyLoss: `${formatPercent(view.dailyLossPct)}${limitPct != null ? ` of ${formatPercent(limitPct)}` : ""}`,
    dailyLossValue: view.dailyLossPct,
    dailyLossMax: limitPct,
    recent,
    risk: [
      { label: "Risk per trade", value: formatPercent(r.riskPct) },
      { label: "Max daily loss", value: dailyLimit },
      { label: "Max open trades", value: String(r.maxOpenTrades) },
      { label: "Minimum R:R", value: r.minRiskReward.toFixed(1) },
      { label: "Max lot size", value: r.maxLot == null ? "No cap" : formatLots(r.maxLot) },
      { label: "Allowed symbols", value: r.allowedSymbols.length === 0 ? "All" : `${r.allowedSymbols.length}` },
      { label: "Price drift tolerance", value: Object.keys(r.driftTolerance).length === 0 ? "Default" : "Custom" },
    ],
    riskSummary: `${formatPercent(r.riskPct)} per trade, ${dailyLimit} daily loss`,
    symbols: Object.entries(r.symbolMap).map(([ours, broker]) => ({ ours, broker })),
  };
}
