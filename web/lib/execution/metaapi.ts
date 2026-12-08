import "server-only";
import { driftPointsFor } from "@/lib/domain/risk";
import { readAccount, tradingApi } from "@/lib/metaapi/api";
import {
  brokerDayStart,
  brokerOffsetMs,
  carriesClientId,
  dailyLossPct,
  toQuote,
  toSymbolSpec,
  tradableNow,
  type MetaSpec,
} from "@/lib/metaapi/market";
import { actionType, classifyTrade } from "@/lib/metaapi/trade";
import {
  calculateMargin,
  readAccountInformation,
  readDeals,
  readHistoryOrders,
  readOrders,
  readPosition,
  readPositions,
  readPrice,
  readServerTime,
  readSpecification,
  readSymbols,
  sendTrade,
  type TradingTarget,
} from "@/lib/metaapi/trading";
import {
  BrokerUnavailableError,
  type AccountState,
  type Broker,
  type BrokerAccount,
  type FoundOrder,
  type OrderRequest,
  type PlaceResult,
  type SymbolMarket,
} from "./broker";

/**
 * The broker connection for real accounts: MetaApi's trading API (lib/metaapi/trading.ts).
 * Reads cost nothing; MetaApi bills the hours an account is deployed, which this never changes.
 * An account that isn't deployed and connected reads as offline rather than being asked again
 * and again (MetaApi answers repeated calls to undeployed accounts with 429).
 */

/** Specs change rarely; prices are always read fresh. */
const SPEC_TTL_MS = 10 * 60_000;
/** The broker's clock offset changes twice a year, with daylight saving. */
const OFFSET_TTL_MS = 30 * 60_000;
/** How far back an order is looked for by its clientId. */
const LOOKUP_DAYS = 7;

const specs = new Map<string, { spec: MetaSpec; at: number }>();
const offsets = new Map<string, { offsetMs: number; at: number }>();
const regions = new Map<string, string>();

/** Where the account's trading API is; MetaApi's own record fills in a region Trill hasn't saved. */
async function targetOf(account: BrokerAccount): Promise<TradingTarget | null> {
  const id = account.metaapiAccountId;
  if (!id) return null;
  let region = account.region ?? regions.get(id) ?? null;
  if (!region) {
    region = (await readAccount(id))?.region ?? null;
    if (region) regions.set(id, region);
  }
  return region ? { metaapiAccountId: id, region } : null;
}

async function specOf(target: TradingTarget, brokerSymbol: string): Promise<MetaSpec | null> {
  const key = `${target.metaapiAccountId}|${brokerSymbol}`;
  const cached = specs.get(key);
  if (cached && Date.now() - cached.at < SPEC_TTL_MS) return cached.spec;
  const spec = await readSpecification(target, brokerSymbol);
  if (spec) specs.set(key, { spec, at: Date.now() });
  return spec;
}

async function offsetOf(target: TradingTarget): Promise<number> {
  const cached = offsets.get(target.metaapiAccountId);
  if (cached && Date.now() - cached.at < OFFSET_TTL_MS) return cached.offsetMs;
  const time = await readServerTime(target);
  const offsetMs = brokerOffsetMs(time.time, time.brokerTime);
  offsets.set(target.metaapiAccountId, { offsetMs, at: Date.now() });
  return offsetMs;
}

function offline(account: BrokerAccount): AccountState {
  return {
    connected: false,
    tradeAllowed: true,
    investor: false,
    balance: account.balance ?? 0,
    freeMargin: account.freeMargin ?? 0,
    currency: account.currency ?? "",
    openTrades: 0,
    dailyLossPct: 0,
  };
}

export function metaApiBroker(): Broker {
  return {
    name: "metaapi",

    async accountState(account) {
      const id = account.metaapiAccountId;
      if (!id) return offline(account);
      // MetaApi's own record first: only a deployed, connected account can be read or traded.
      const record = await readAccount(id);
      if (!record || record.state !== "DEPLOYED" || record.connectionStatus !== "CONNECTED") return offline(account);
      if (record.region) regions.set(id, record.region);
      const target = await targetOf({ ...account, region: record.region ?? account.region });
      if (!target) return offline(account);

      const now = new Date();
      const [info, positions, offsetMs] = await Promise.all([
        readAccountInformation(target),
        readPositions(target),
        offsetOf(target),
      ]);
      // Connected, but its terminal hasn't synchronised the account yet.
      if (!info) return offline(account);
      const deals = await readDeals(target, brokerDayStart(now, offsetMs), new Date(now.getTime() + 60_000));
      return {
        connected: true,
        tradeAllowed: info.tradeAllowed,
        investor: info.investor,
        balance: info.balance,
        freeMargin: info.freeMargin,
        currency: info.currency,
        openTrades: positions.length,
        dailyLossPct: dailyLossPct({ balance: info.balance, deals, positions }),
      };
    },

    async market(account, symbol, brokerSymbol): Promise<SymbolMarket | null> {
      const target = await targetOf(account);
      if (!target) return null;
      const [spec, price] = await Promise.all([specOf(target, brokerSymbol), readPrice(target, brokerSymbol)]);
      if (!spec || !price) return null;
      const symbolSpec = toSymbolSpec(symbol, spec, price);
      if (!symbolSpec) return null;
      const quote = toQuote(price);
      return {
        spec: symbolSpec,
        quote,
        tradable: tradableNow(spec, new Date(), brokerOffsetMs(price.time, price.brokerTime)),
        driftPoints: driftPointsFor({}, symbol, quote, symbolSpec.tickSize),
      };
    },

    async requiredMargin(account, order) {
      const target = await targetOf(account);
      if (!target) return null;
      const side = order.direction === "long" ? "ask" : "bid";
      const openPrice = order.openPrice ?? (await readPrice(target, order.brokerSymbol))?.[side];
      if (!openPrice) return null;
      return calculateMargin(target, {
        symbol: order.brokerSymbol,
        type: order.direction === "long" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL",
        volume: order.volume,
        openPrice,
      });
    },

    async placeOrder(account, order: OrderRequest): Promise<PlaceResult> {
      // Anything that fails before the order goes out certainly placed nothing.
      let target: TradingTarget | null;
      try {
        target = await targetOf(account);
        if (target) await tradingApi(target.region);
      } catch (error) {
        throw new BrokerUnavailableError(String(error).slice(0, 200));
      }
      if (!target) throw new BrokerUnavailableError("This account isn't connected through MetaApi.");

      // A network failure or timeout from here on is thrown as it is: the outcome is unknown.
      const raw = await sendTrade(target, {
        actionType: actionType(order.direction, order.type),
        symbol: order.brokerSymbol,
        volume: order.volume,
        ...(order.openPrice != null ? { openPrice: order.openPrice } : {}),
        stopLoss: order.stopLoss,
        takeProfit: order.takeProfit,
        clientId: order.clientId,
      });
      const outcome = classifyTrade(raw.status, raw.body);
      switch (outcome.kind) {
        case "unavailable":
          throw new BrokerUnavailableError(outcome.message);
        case "unknown":
          throw new Error(outcome.message);
        case "rejected":
          return outcome;
        case "ok": {
          const orderId = outcome.orderId ?? outcome.positionId;
          // Accepted without a ticket: the worker finds it by its clientId instead.
          if (!orderId) throw new Error("MetaApi accepted the order without an order number.");
          if (order.type !== "market") return { kind: "placed", orderId };
          // In MetaTrader 5 a position takes the ticket of the order that opened it.
          const position = await readPosition(target, outcome.positionId ?? orderId).catch(() => null);
          return { kind: "filled", orderId, fillPrice: position?.openPrice ?? null };
        }
      }
    },

    async findOrder(account, clientId): Promise<FoundOrder | null> {
      const target = await targetOf(account);
      if (!target) return null;
      const [positions, orders] = await Promise.all([readPositions(target), readOrders(target)]);
      const position = positions.find((p) => carriesClientId(p, clientId));
      if (position) return { orderId: String(position.id), filled: true, fillPrice: position.openPrice };
      const pending = orders.find((o) => carriesClientId(o, clientId));
      if (pending) return { orderId: String(pending.id), filled: false, fillPrice: null };

      // Filled and already closed, or a pending order since cancelled: it existed all the same.
      const now = Date.now();
      const history = await readHistoryOrders(target, new Date(now - LOOKUP_DAYS * 86_400_000), new Date(now + 60_000));
      const past = history.find((o) => carriesClientId(o, clientId) && o.state !== "ORDER_STATE_REJECTED");
      if (!past) return null;
      const filled = past.state === "ORDER_STATE_FILLED" || past.state === "ORDER_STATE_PARTIAL";
      return { orderId: String(past.id), filled, fillPrice: filled ? past.openPrice : null };
    },

    async symbols(account) {
      const target = await targetOf(account);
      return target ? readSymbols(target) : [];
    },
  };
}
