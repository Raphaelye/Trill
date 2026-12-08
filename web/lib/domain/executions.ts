import type { SkipReasonCode } from "./skipReasons";

/**
 * One job per selected account (PRD §6.9, §9.3, §10 executions).
 * Order types are MetaTrader's own names, so they stay buy/sell even though the user picks
 * Long/Short: a Long far below the ask becomes a buy limit, and so on.
 */
export type OrderType = "market" | "buy_limit" | "buy_stop" | "sell_limit" | "sell_stop";

export type ExecutionStatus =
  | "queued"
  | "placing"
  /** Pending order accepted by the broker. */
  | "placed"
  | "filled"
  | "skipped"
  | "failed"
  /** MetaApi outage or rate limit; retrying with backoff (§9.3). */
  | "delayed"
  /** Timed out and no order with our client ID was found: "Unconfirmed, verify on broker". */
  | "unconfirmed";

export interface Execution {
  id: string;
  signalId: string;
  accountId: string;
  orderType: OrderType;
  lotSize: number;
  /** In the account currency. Recalculated on the server at run time, never trusted from the client. */
  riskAmount: number;
  status: ExecutionStatus;
  /** Stored in one column (skip_or_error_code): a skip reason, or the broker's code for a failure. */
  code: { kind: "skip"; code: SkipReasonCode } | { kind: "error"; code: string } | null;
  /** Plain-language message shown to the user. */
  message: string | null;
  brokerOrderId: string | null;
  fillPrice: number | null;
  /** Tag written on the broker order, used to reconcile after a timeout without duplicating. */
  clientId: string;
  /** The trader may send it again from the signal's page: a failure the broker may not repeat, or an unconfirmed order. */
  retryable: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Still on its way to the broker: the worker has more to do. */
export const IN_FLIGHT_STATUSES: readonly ExecutionStatus[] = ["queued", "placing", "delayed"];

export function isInFlight(status: ExecutionStatus): boolean {
  return IN_FLIGHT_STATUSES.includes(status);
}
