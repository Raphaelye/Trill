import type { AccountSnapshot, TradingAccount } from "@/lib/domain/accounts";
import type { Direction } from "@/lib/domain/direction";
import type { Execution } from "@/lib/domain/executions";
import type { PlanId } from "@/lib/domain/plans";
import type { TrialState } from "@/lib/domain/trial";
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
  /** The account currency; empty until the account has reached its broker once. */
  currency: string;
  isDemo: boolean;
  /** When the account was added, if it has never reached its broker; null once it has. */
  neverConnectedSince: Date | null;
  /** Why the account is offline, in words for the trader. */
  statusReason: string | null;
  /** Open positions; null until read from MetaApi. */
  openTrades: number | null;
  /** Today's realised plus floating loss, as a percent of balance; null until read from MetaApi. */
  dailyLossPct: number | null;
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
  /** Signals started in the plan's current period (the trial, this week on Pro, today on Premium). */
  signalsUsed: number;
  accountsUsed: number;
  /** Where the free trial stands; null on a paid plan. */
  trial: TrialState | null;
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
   * Distance from Entry, in points, inside which the trader picks Market or a pending order: the
   * account's own tolerance for the symbol, else driftPointsFor's default (lib/domain/risk.ts).
   */
  driftPoints: number;
}

/** One online account as its broker reported it a moment ago (readConfirmMarket). */
export interface LiveAccount {
  /** False when the broker couldn't be asked at all; the account is then treated as offline. */
  reached: boolean;
  connected: boolean;
  investor: boolean;
  tradeAllowed: boolean;
  balance: number;
  openTrades: number;
  dailyLossPct: number;
  /** This broker's spec and quote for the symbol asked about; null when it has none. */
  market: (MarketView & { tradable: boolean }) | null;
}

/** The confirmation screen's live reading for one symbol, refreshed every few seconds. */
export interface LiveMarket {
  symbol: string | null;
  /** By account ID; only enabled accounts Trill has as online are read. */
  accounts: Record<string, LiveAccount>;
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
  /** Symbols the trader's accounts can trade: the symbol field offers these. */
  symbols: string[];
  /**
   * True for the trader's own accounts: specs, quotes and figures come from their brokers while
   * the screen is open (LiveMarket). False for the `?sample=` previews, which use `market`.
   */
  live: boolean;
  /** Sample specs and quotes keyed by our symbol; empty when `live`. */
  market: Record<string, MarketView>;
}
