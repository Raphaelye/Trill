/**
 * Why an account can't trade a signal (PRD §8). Each account is checked at preview and again
 * at execution time. Skipped accounts stay visible with their reason and never fail the batch.
 *
 * Messages use {placeholders} filled by formatSkipReason().
 */
export const SKIP_REASONS = {
  ACCOUNT_DISABLED: {
    message: "Account is disabled.",
    action: "Enable it in account settings.",
  },
  ACCOUNT_OFFLINE: {
    message: "Account is offline or still connecting.",
    action: "Wait and retry, or check the broker's status.",
  },
  AUTH_FAILED: {
    message: "Broker login failed. Reconnect this account.",
    action: "Reconnect with the new password.",
  },
  INVESTOR_PASSWORD: {
    message: "This account is connected with an investor (read-only) password.",
    action: "Reconnect using the master password.",
  },
  TRADING_NOT_ALLOWED: {
    message: "Trading is disabled on this account.",
    action: "Contact your broker.",
  },
  SYMBOL_NOT_FOUND: {
    message: "Symbol {symbol} not found on this broker.",
    action: "Set a symbol mapping.",
  },
  SYMBOL_NOT_ALLOWED: {
    message: "Symbol not in this account's allowed list.",
    action: "Edit allowed symbols.",
  },
  MARKET_CLOSED: {
    message: "Market is closed for this symbol.",
    action: "Retry when it opens, or use a pending order.",
  },
  DAILY_LOSS_LIMIT: {
    message: "Daily loss limit reached.",
    action: "Wait until the daily reset or adjust the limit.",
  },
  MAX_OPEN_TRADES: {
    message: "Maximum open trades reached ({open}/{max}).",
    action: "Close a trade or raise the cap.",
  },
  RR_BELOW_MIN: {
    message: "R:R {rr} is below this account's minimum ({min}).",
    action: "Adjust the levels or the setting.",
  },
  LOT_BELOW_MIN: {
    message: "Risk too small for minimum lot size ({min}).",
    action: "Increase risk % or balance.",
  },
  LOT_ABOVE_MAX: {
    message: "Lot size capped at {lot}.",
    action: "Review the cap.",
  },
  INSUFFICIENT_MARGIN: {
    message: "Not enough free margin.",
    action: "Reduce risk or close positions.",
  },
  SL_TOO_CLOSE: {
    message: "Stop distance is below the broker's minimum.",
    action: "Widen the stop loss or take profit.",
  },
  PRICE_DRIFTED: {
    message: "Price has moved {points} points from entry.",
    action: "Refresh the price, edit Entry, or use a pending order.",
  },
  SUBSCRIPTION_LIMIT: {
    message: "Account exceeds your plan limit.",
    action: "Upgrade, or remove an account.",
  },
  DUPLICATE_SIGNAL: {
    message: "This signal was already executed.",
    action: "Check history.",
  },
  // Not in PRD §8's table: Pause all (§6.11) stops orders still waiting in the queue, rather than
  // holding them to go out later at prices the trader never saw.
  EXECUTION_PAUSED: {
    message: "Execution was paused before this order was sent.",
    action: "Resume execution and start the signal again.",
  },
} as const satisfies Record<string, { message: string; action: string }>;

export type SkipReasonCode = keyof typeof SKIP_REASONS;

/**
 * LOT_ABOVE_MAX lowers the lot to the cap and still trades: it is shown as a warning,
 * not a skip (unless the cap makes the trade invalid, which the risk engine reports separately).
 */
export const WARNING_ONLY: ReadonlySet<SkipReasonCode> = new Set(["LOT_ABOVE_MAX"]);

export function formatSkipReason(
  code: SkipReasonCode,
  values: Record<string, string | number> = {},
): string {
  return SKIP_REASONS[code].message.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
