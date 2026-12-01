import type { AccountSnapshot, TradingAccount } from "@/lib/domain/accounts";
import type { Direction } from "@/lib/domain/direction";
import type { Execution } from "@/lib/domain/executions";
import type { PlanId } from "@/lib/domain/plans";
import type { ParseResult, PriceLevels, Signal } from "@/lib/domain/signals";
import type { Quote, SymbolSpec } from "@/lib/domain/symbols";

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

/** A symbol's spec and live quote, for sizing and the order type on the confirmation screen. */
export interface MarketView {
  spec: SymbolSpec;
  quote: Quote;
  /**
   * Distance from Entry, in points, inside which the trader picks Market or a pending order.
   * Provisional: the PRD keeps drift tolerance per account and symbol class, still to be defined.
   */
  driftPoints: number;
}

/** Where reading the chart got to (PRD §6.5, §9.1). */
export type ParseState =
  | { status: "reading" }
  | { status: "read"; result: ParseResult }
  /** Not a chart, or no position box found: manual entry with the image beside it. */
  | { status: "no_box" }
  /**
   * The reader is down, timed out, or answered badly twice: manual entry, so the trader is never
   * blocked. `message` replaces the default line when there is something more useful to say.
   */
  | { status: "unavailable"; message?: string };

/** A signal between choosing the chart and confirming it. */
export interface SignalDraft {
  direction: Direction;
  imageUrl: string;
  imageAlt: string;
  parse: ParseState;
}

export interface ConfirmData {
  accounts: AccountView[];
  plan: PlanUsage;
  /** Keyed by our symbol. */
  market: Record<string, MarketView>;
}
