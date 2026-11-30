import type { AccountSnapshot, TradingAccount } from "@/lib/domain/accounts";
import type { Execution } from "@/lib/domain/executions";
import type { PlanId } from "@/lib/domain/plans";
import type { PriceLevels, Signal } from "@/lib/domain/signals";

/**
 * What the signed-in screens render. Each view wraps a domain record with the figures a screen
 * needs next to it, so pages never reach into MetaApi or the database themselves.
 */

export interface AccountView {
  account: TradingAccount;
  /** Live figures from MetaApi; null while the account is idle, connecting or offline. */
  snapshot: AccountSnapshot | null;
  /** Shown in place of the live balance while there is no snapshot. */
  lastKnownBalance: number | null;
  currency: string;
  isDemo: boolean;
  openTrades: number;
  /** Today's realised plus floating loss, as a percent of balance. */
  dailyLossPct: number;
}

export interface ExecutionView extends Execution {
  /** The account's label when the order ran, so history survives a rename or delete. */
  accountLabel: string;
  currency: string;
}

export interface SignalView {
  signal: Signal;
  timeframe: string | null;
  /** Decimal places the symbol's prices are quoted to. */
  priceDigits: number;
  /** What the chart reader returned, kept when the user changed a level (signal.wasEdited). */
  readLevels: PriceLevels | null;
  /** Short-lived URL of the uploaded chart; null when there is no image to show. */
  imageUrl: string | null;
  executions: ExecutionView[];
}

export interface PlanUsage {
  planId: PlanId;
  /** Signals started in the plan's current period (this week for Free and Pro, today for Premium). */
  signalsUsed: number;
  accountsUsed: number;
}

export interface AppData {
  /** The moment the data was read; every "Today" and "2 hours ago" is measured from it. */
  now: Date;
  accounts: AccountView[];
  /** Newest first. */
  signals: SignalView[];
  plan: PlanUsage;
}
