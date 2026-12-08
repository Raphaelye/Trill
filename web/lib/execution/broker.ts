import type { ConnectionStatus } from "@/lib/domain/accounts";
import type { Direction } from "@/lib/domain/direction";
import type { OrderType } from "@/lib/domain/executions";
import type { Quote, SymbolSpec } from "@/lib/domain/symbols";

/**
 * What the execution worker asks of a broker connection (PRD §6.9, §9.3). MetaApi is the
 * implementation (lib/execution/metaapi.ts); tests stand in their own. The worker, Execute and
 * the confirmation screen's live figures never talk to MetaApi directly, only through this.
 *
 * Every method may throw. Before an order is sent, a throw means the broker couldn't be reached
 * and nothing was placed. From placeOrder, only a BrokerUnavailableError means that: any other
 * throw, or no answer in time, leaves the outcome unknown, and the worker looks the order up by
 * its clientId before doing anything else.
 */

/** The account an order goes to, as the database has it. */
export interface BrokerAccount {
  /** Trill's account ID. */
  id: string;
  metaapiAccountId: string | null;
  region: string | null;
  status: ConnectionStatus;
  /** Last figures saved from the broker. */
  balance: number | null;
  freeMargin: number | null;
  currency: string | null;
}

/** The account as the broker sees it right now, for the run-time re-check. */
export interface AccountState {
  connected: boolean;
  /** False when the broker or the account doesn't allow trading (TRADING_NOT_ALLOWED). */
  tradeAllowed: boolean;
  /** Connected with an investor (read-only) password (INVESTOR_PASSWORD). */
  investor: boolean;
  balance: number;
  freeMargin: number;
  currency: string;
  openTrades: number;
  /** Today's realised plus floating loss, in percent of balance (PRD §7.2). */
  dailyLossPct: number;
}

/** One symbol at this broker, right now. */
export interface SymbolMarket {
  spec: SymbolSpec;
  quote: Quote;
  /** The session is open. */
  tradable: boolean;
  /**
   * Distance from Entry, in points, inside which a market order may go, by default (driftPointsFor
   * in lib/domain/risk.ts); an account's own tolerance for the symbol replaces it.
   */
  driftPoints: number;
}

export interface OrderRequest {
  /** Our symbol, e.g. "NAS100", and the broker's name for it, e.g. "US100.cash". */
  symbol: string;
  brokerSymbol: string;
  direction: Direction;
  type: OrderType;
  volume: number;
  /** Entry for a pending order; null for a market order, which goes at the current price. */
  openPrice: number | null;
  stopLoss: number;
  takeProfit: number;
  /** Written on the order, so it can be found again after a lost answer. */
  clientId: string;
}

export type PlaceResult =
  /** A pending order the broker accepted. */
  | { kind: "placed"; orderId: string }
  /** A market order the broker filled; the price is null when it couldn't be read back. */
  | { kind: "filled"; orderId: string; fillPrice: number | null }
  /**
   * The broker refused it, so nothing exists. `retry` is what the worker may do by itself: a
   * requote or off quotes is tried again at a fresh price, a busy server after a short wait.
   * `retryable` is whether the trader may send it again from the signal's page.
   */
  | { kind: "rejected"; code: string; message: string; retry: "requote" | "busy" | "no"; retryable: boolean };

/** An order or position at the broker carrying a given clientId. */
export interface FoundOrder {
  orderId: string;
  filled: boolean;
  fillPrice: number | null;
}

export interface Broker {
  /** For logs: "metaapi", or "test" in the live database test. */
  name: string;
  accountState(account: BrokerAccount): Promise<AccountState>;
  /** Null when this broker doesn't have the symbol. */
  market(account: BrokerAccount, symbol: string, brokerSymbol: string): Promise<SymbolMarket | null>;
  /**
   * Margin the order needs, in the account currency. Null (or no method) when it can't be worked
   * out: the broker's own check then refuses an order the margin can't cover.
   */
  requiredMargin?(account: BrokerAccount, order: OrderRequest): Promise<number | null>;
  placeOrder(account: BrokerAccount, order: OrderRequest): Promise<PlaceResult>;
  findOrder(account: BrokerAccount, clientId: string): Promise<FoundOrder | null>;
  /** Every symbol name the broker offers this account, for symbols with no mapping. */
  symbols?(account: BrokerAccount): Promise<string[]>;
}

/** The broker couldn't be reached (an outage, a rate limit) and certainly placed nothing. */
export class BrokerUnavailableError extends Error {
  constructor(message = "The broker connection is unavailable.") {
    super(message);
    this.name = "BrokerUnavailableError";
  }
}
