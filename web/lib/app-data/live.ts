import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { brokerSymbolFor } from "@/lib/domain/symbols";
import type { AccountState, Broker, SymbolMarket } from "@/lib/execution/broker";
import { getBroker } from "@/lib/execution/brokers";
import { brokerAccountOf, type AccountRow } from "./accounts";

/**
 * Each online account as its broker sees it right now, with its spec and quote for one symbol:
 * what the confirmation screen sizes with and what Execute checks again (PRD §6.7, §6.9, §7.1).
 * Reads only; nothing here starts or stops an account.
 */

export interface LiveReading {
  /** Null when the broker couldn't be asked. */
  state: AccountState | null;
  market: SymbolMarket | null;
  /** The broker's symbol names as used for this reading (newer than the row's when just read). */
  brokerSymbols: string[];
  /** The broker's symbol list was read and saved for the first time (or the first in a day). */
  symbolsSaved: boolean;
}

/** One slow account mustn't hold the others' figures back. */
const ACCOUNT_TIMEOUT_MS = 10_000;
/** Brokers add and drop symbols rarely; the list is read again after this. */
const SYMBOLS_TTL_MS = 24 * 60 * 60_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Only these are read: an idle or offline account isn't deployed, and asking it costs a 429. */
export function isReadable(row: AccountRow): boolean {
  return row.enabled && row.status === "online" && row.metaapiAccountId != null;
}

/** The broker's symbol names, read and saved when Trill has none or they're a day old. */
async function symbolsOf(broker: Broker, row: AccountRow): Promise<{ symbols: string[]; saved: boolean }> {
  const fresh = row.brokerSymbolsAt && Date.now() - row.brokerSymbolsAt.getTime() < SYMBOLS_TTL_MS;
  if ((row.brokerSymbols.length > 0 && fresh) || !broker.symbols) return { symbols: row.brokerSymbols, saved: false };
  const symbols = await broker.symbols(brokerAccountOf(row));
  if (symbols.length === 0) return { symbols: row.brokerSymbols, saved: false };
  await saveSymbols(row.id, symbols);
  return { symbols, saved: true };
}

export async function saveSymbols(accountId: string, symbols: string[]): Promise<void> {
  await db()
    .update(schema.tradingAccounts)
    .set({ brokerSymbols: symbols, brokerSymbolsAt: new Date() })
    .where(eq(schema.tradingAccounts.id, accountId));
}

async function readOne(broker: Broker, row: AccountRow, symbol: string | null): Promise<LiveReading> {
  const account = brokerAccountOf(row);
  const state = await broker.accountState(account);
  if (!state.connected) return { state, market: null, brokerSymbols: row.brokerSymbols, symbolsSaved: false };
  const { symbols, saved } = await symbolsOf(broker, row);
  const brokerSymbol = symbol ? brokerSymbolFor(symbol, row.symbolMap, symbols) : null;
  const market = symbol && brokerSymbol ? await broker.market(account, symbol, brokerSymbol) : null;
  // The trader's own tolerance for the symbol replaces the default (PRD §6.3).
  const own = symbol ? row.driftTolerance[symbol] : undefined;
  return {
    state,
    market: market && own ? { ...market, driftPoints: own } : market,
    brokerSymbols: symbols,
    symbolsSaved: saved,
  };
}

/** Reads every readable row at once. Rows that aren't readable are left out. */
export async function readLive(rows: readonly AccountRow[], symbol: string | null): Promise<Map<string, LiveReading>> {
  const broker = getBroker();
  const readings = new Map<string, LiveReading>();
  if (!broker) return readings;
  await Promise.all(
    rows.filter(isReadable).map(async (row) => {
      try {
        readings.set(row.id, await withTimeout(readOne(broker, row, symbol), ACCOUNT_TIMEOUT_MS));
      } catch (error) {
        console.error(JSON.stringify({ event: "live_read_error", accountId: row.id, message: String(error).slice(0, 300) }));
        readings.set(row.id, { state: null, market: null, brokerSymbols: row.brokerSymbols, symbolsSaved: false });
      }
    }),
  );
  return readings;
}
