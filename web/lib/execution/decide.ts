import type { TradingAccount } from "@/lib/domain/accounts";
import type { Direction } from "@/lib/domain/direction";
import type { OrderType } from "@/lib/domain/executions";
import { brokerSkip, planOrder, previewAccount } from "@/lib/domain/risk";
import type { PriceLevels } from "@/lib/domain/signals";
import type { SkipReasonCode } from "@/lib/domain/skipReasons";
import type { AccountState, OrderRequest, SymbolMarket } from "./broker";

/**
 * The run-time re-check (PRD §6.9, §8): the moment before an order goes out, the account is
 * checked again with the broker's figures and the lots are worked out again, with the same risk
 * engine the confirmation screen previewed with. Nothing the browser sent is trusted for size.
 *
 * The order type the trader confirmed is kept. If the price has moved so that it no longer fits
 * (a market order now too far from Entry, or a pending order whose side of the price has flipped),
 * the account is skipped as PRICE_DRIFTED rather than sent as something else (PRD §9.4).
 */

export interface RunCheck {
  direction: Direction;
  symbol: string;
  levels: PriceLevels;
  /** What the trader confirmed. */
  orderType: OrderType;
  /** The account's settings, as saved now. */
  account: TradingAccount;
  state: AccountState;
  /** Null when the broker doesn't have the symbol, or the account has no mapping for it. */
  market: SymbolMarket | null;
  clientId: string;
}

export type RunDecision =
  | { kind: "skip"; code: SkipReasonCode; values?: Record<string, string | number> }
  | { kind: "send"; order: OrderRequest; lots: number; riskAmount: number };

function skip(code: SkipReasonCode, values?: Record<string, string | number>): RunDecision {
  return { kind: "skip", code, values };
}

export function decideOrder(input: RunCheck): RunDecision {
  const { account, state, market, levels, direction } = input;

  if (!account.enabled) return skip("ACCOUNT_DISABLED");
  const gate = brokerSkip(state, null);
  if (gate) return skip(gate);

  // The broker has just answered, so the account is online whatever the saved status says.
  const preview = previewAccount({
    account: { ...account, status: "online" },
    balance: state.balance,
    openTrades: state.openTrades,
    dailyLossPct: state.dailyLossPct,
    symbol: input.symbol,
    levels,
    spec: market?.spec ?? null,
  });
  if (preview.kind === "skip") return skip(preview.code, preview.values);
  if (preview.kind !== "ready" || !market) return skip("ACCOUNT_OFFLINE");
  if (!market.tradable) return skip("MARKET_CLOSED");

  const tick = market.spec.tickSize;
  const drift = account.risk.driftTolerance[input.symbol] ?? market.driftPoints;
  const plan = planOrder(direction, levels.entry, market.quote, drift * tick);
  const drifted = input.orderType === "market" ? !plan.near : plan.pending !== input.orderType;
  if (drifted) return skip("PRICE_DRIFTED", { points: Math.round(plan.distance / tick) });

  return {
    kind: "send",
    lots: preview.lots,
    riskAmount: preview.riskAmount,
    order: {
      symbol: input.symbol,
      brokerSymbol: preview.brokerSymbol,
      direction,
      type: input.orderType,
      volume: preview.lots,
      openPrice: input.orderType === "market" ? null : levels.entry,
      stopLoss: levels.stopLoss,
      takeProfit: levels.takeProfit,
      clientId: input.clientId,
    },
  };
}
