/**
 * A symbol's trading specification at one broker (PRD §7.1). Read per account from MetaApi and
 * never hard-coded: brokers differ in contract size, tick value and volume steps.
 */
export interface SymbolSpec {
  /** Our symbol, e.g. "XAUUSD". The broker's own name comes from brokerSymbolFor below. */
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

/**
 * What a broker adds to a standard name: a lowercase tail ("XAUUSDm", "EURUSDpro") or one that
 * starts with a separator ("XAUUSD.r", "US100.cash", "US30_x10m", "EURUSD+"). An uppercase letter
 * or a digit straight after the name makes a different instrument: XAUUSDT is not XAUUSD, and
 * XAUUSD247m is not XAUUSD.
 */
const BROKER_SUFFIX = /^(?:[._+\-#!~][A-Za-z0-9._+\-#!~]*|[a-z][a-z0-9]*)$/;

/** "XAUUSDm" → "XAUUSD", "US100.cash" → "US100". A name with no suffix is kept as it is. */
export function canonicalSymbol(brokerSymbol: string): string {
  const match = /^([A-Z0-9]+)(.*)$/.exec(brokerSymbol);
  if (!match) return brokerSymbol;
  const [, name, rest] = match;
  return rest === "" || BROKER_SUFFIX.test(rest) ? name : brokerSymbol;
}

/**
 * This broker's name for our symbol: the account's symbol map first (the trader's word), then the
 * same name in the broker's list, then the only sensible suffixed form of it, the shortest if
 * there are several ("US30m" before "US30_x10m"). Null when none of those exists, so the account is
 * skipped as SYMBOL_NOT_FOUND rather than sent to a guess.
 *
 * A mapped name is checked against the broker's list when Trill has one, and spelled as the broker
 * spells it ("xauusdm" → "XAUUSDm"): MetaApi takes 5–10 s to answer 404 for a name it doesn't
 * have, so a typo would otherwise read as a slow, offline account. Without a list it is trusted.
 */
export function brokerSymbolFor(
  symbol: string,
  symbolMap: Readonly<Record<string, string>>,
  brokerSymbols: readonly string[] = [],
): string | null {
  const mapped = symbolMap[symbol];
  if (mapped) {
    if (brokerSymbols.length === 0 || brokerSymbols.includes(mapped)) return mapped;
    const lower = mapped.toLowerCase();
    return brokerSymbols.find((name) => name.toLowerCase() === lower) ?? null;
  }
  if (!symbol) return null;
  if (brokerSymbols.includes(symbol)) return symbol;
  const suffixed = brokerSymbols
    .filter((name) => name.startsWith(symbol) && BROKER_SUFFIX.test(name.slice(symbol.length)))
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  return suffixed[0] ?? null;
}
