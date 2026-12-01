/**
 * A symbol's trading specification at one broker (PRD §7.1). Read per account from MetaApi and
 * never hard-coded: brokers differ in contract size, tick value and volume steps.
 */
export interface SymbolSpec {
  /** Our symbol, e.g. "XAUUSD". The broker's own name comes from the account's symbol map. */
  symbol: string;
  /** Decimal places prices are quoted to. */
  digits: number;
  /** Smallest price step, one point. */
  tickSize: number;
  /** What one tick is worth on one lot, in the account currency. */
  tickValue: number;
  volumeMin: number;
  volumeStep: number;
  volumeMax: number;
  /** The broker's minimum distance from price to SL or TP, in points. 0 means no minimum. */
  stopsLevel: number;
}

export interface Quote {
  bid: number;
  ask: number;
}
