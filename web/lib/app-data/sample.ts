import { DEFAULT_RISK_SETTINGS, type ConnectionStatus, type RiskSettings, type TradingAccount } from "@/lib/domain/accounts";
import type { Direction } from "@/lib/domain/direction";
import type { Execution, ExecutionStatus, OrderType } from "@/lib/domain/executions";
import { PLANS } from "@/lib/domain/plans";
import type { PriceLevels, Signal } from "@/lib/domain/signals";
import { formatSkipReason, type SkipReasonCode } from "@/lib/domain/skipReasons";
import { signalPeriodStart } from "./derive";
import type { AccountView, AppData, ExecutionView, SignalView } from "./types";

/**
 * SAMPLE DATA, shown until the backend exists (PRD §10 tables, MetaApi snapshots).
 * The same accounts and XAUUSD Short trade as the landing page (the design canvas still says
 * Alpha–Delta). Names are what a trader types in Connect account, e.g. "FTMO Challenge".
 * Lots are risk ÷ (stop × value per lot), rounded down to the 0.01 step, and every total on
 * screen is summed from these rows, never typed in.
 *
 * "new" is a first visit: no accounts, no signals, Free plan. Open /dashboard?sample=new.
 */
export type SampleScenario = "returning" | "new";

const USER_ID = "sample-user";

function account(
  id: string,
  label: string,
  broker: string,
  server: string,
  platform: TradingAccount["platform"],
  status: ConnectionStatus,
  risk: Partial<RiskSettings> = {},
): TradingAccount {
  return {
    id,
    userId: USER_ID,
    metaapiAccountId: `mapi-${id}`,
    label,
    broker,
    server,
    platform,
    risk: { ...DEFAULT_RISK_SETTINGS, ...risk },
    enabled: true,
    status,
  };
}

const SYMBOL_MAP = { XAUUSD: "XAUUSD", EURUSD: "EURUSD", GBPJPY: "GBPJPY", NAS100: "US100.cash" };

function sampleAccounts(): AccountView[] {
  return [
    {
      account: account("ftmo", "FTMO Challenge", "FTMO", "FTMO-Server3", "mt5", "online", {
        riskPct: 0.5,
        symbolMap: SYMBOL_MAP,
      }),
      snapshot: { balance: 100_000, equity: 100_236.4, freeMargin: 96_412.8, currency: "USD" },
      lastKnownBalance: 100_000,
      currency: "USD",
      isDemo: false,
      openTrades: 2,
      dailyLossPct: 0.4,
    },
    {
      account: account("exness", "Exness Live", "Exness", "Exness-Real8", "mt4", "online", {
        symbolMap: { XAUUSD: "XAUUSDm", EURUSD: "EURUSDm", GBPJPY: "GBPJPYm", USDJPY: "USDJPYm" },
      }),
      snapshot: { balance: 25_000, equity: 24_912.75, freeMargin: 24_168.3, currency: "USD" },
      lastKnownBalance: 25_000,
      currency: "USD",
      isDemo: false,
      openTrades: 1,
      dailyLossPct: 0.3,
    },
    {
      account: account("icmarkets", "IC Markets Raw", "IC Markets", "ICMarketsSC-Demo", "mt5", "online", {
        symbolMap: { XAUUSD: "XAUUSD", EURUSD: "EURUSD", USDJPY: "USDJPY" },
      }),
      snapshot: { balance: 10_000, equity: 10_184.2, freeMargin: 8_912.6, currency: "USD" },
      lastKnownBalance: 10_000,
      currency: "USD",
      isDemo: true,
      openTrades: 5,
      dailyLossPct: 0,
    },
    {
      account: account("pepperstone", "Pepperstone Razor", "Pepperstone", "Pepperstone-Edge05", "mt4", "idle", {
        symbolMap: { XAUUSD: "XAUUSD", EURUSD: "EURUSD" },
      }),
      snapshot: null,
      lastKnownBalance: 5_000,
      currency: "USD",
      isDemo: false,
      openTrades: 0,
      dailyLossPct: 0,
    },
  ];
}

interface SampleExecution {
  account: string;
  orderType: OrderType;
  lots: number;
  risk: number;
  status: ExecutionStatus;
  order?: string;
  fill?: number;
  skip?: { code: SkipReasonCode; values?: Record<string, string | number> };
  error?: { code: string; message: string };
}

interface SampleSignal {
  id: string;
  minutesAgo: number;
  symbol: string;
  timeframe: string;
  direction: Direction;
  digits: number;
  levels: PriceLevels;
  readLevels?: PriceLevels;
  image?: string;
  executions: SampleExecution[];
}

const SIGNALS: SampleSignal[] = [
  {
    id: "s-1047",
    minutesAgo: 115,
    symbol: "XAUUSD",
    timeframe: "2H",
    direction: "short",
    digits: 2,
    levels: { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22 },
    readLevels: { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3786.22 },
    image: "/hero/chart-short.jpg",
    executions: [
      { account: "ftmo", orderType: "sell_limit", lots: 0.26, risk: 493.48, status: "placed", order: "48213077" },
      { account: "exness", orderType: "sell_limit", lots: 0.13, risk: 246.74, status: "placed", order: "9917342" },
      {
        account: "icmarkets",
        orderType: "sell_limit",
        lots: 0,
        risk: 0,
        status: "skipped",
        skip: { code: "MAX_OPEN_TRADES", values: { open: 5, max: 5 } },
      },
    ],
  },
  {
    id: "s-1046",
    minutesAgo: 400,
    symbol: "EURUSD",
    timeframe: "1H",
    direction: "long",
    digits: 5,
    levels: { entry: 1.0842, stopLoss: 1.0819, takeProfit: 1.08995 },
    executions: [
      { account: "ftmo", orderType: "market", lots: 2.17, risk: 499.1, status: "filled", order: "48209915", fill: 1.08421 },
      { account: "icmarkets", orderType: "market", lots: 0.43, risk: 98.9, status: "filled", order: "7730114", fill: 1.08422 },
    ],
  },
  {
    id: "s-1045",
    minutesAgo: 27 * 60,
    symbol: "GBPJPY",
    timeframe: "4H",
    direction: "short",
    digits: 3,
    levels: { entry: 191.24, stopLoss: 191.78, takeProfit: 189.62 },
    executions: [
      { account: "ftmo", orderType: "sell_limit", lots: 1.44, risk: 498.96, status: "placed", order: "48177420" },
      {
        account: "exness",
        orderType: "sell_limit",
        lots: 0.72,
        risk: 249.48,
        status: "failed",
        error: { code: "TRADE_RETCODE_PRICE_OFF", message: "The broker rejected the order (off quotes)." },
      },
    ],
  },
  {
    id: "s-1044",
    minutesAgo: 4 * 24 * 60 + 240,
    symbol: "NAS100",
    timeframe: "1H",
    direction: "long",
    digits: 1,
    levels: { entry: 18_250, stopLoss: 18_180, takeProfit: 18_390 },
    executions: [
      { account: "ftmo", orderType: "market", lots: 7.14, risk: 499.8, status: "filled", order: "48120388", fill: 18_250.4 },
      {
        account: "pepperstone",
        orderType: "market",
        lots: 0,
        risk: 0,
        status: "skipped",
        skip: { code: "SYMBOL_NOT_FOUND", values: { symbol: "NAS100" } },
      },
    ],
  },
  {
    id: "s-1043",
    minutesAgo: 7 * 24 * 60 + 120,
    symbol: "USDJPY",
    timeframe: "4H",
    direction: "short",
    digits: 3,
    levels: { entry: 156.42, stopLoss: 156.98, takeProfit: 154.74 },
    executions: [
      { account: "ftmo", orderType: "sell_limit", lots: 1.39, risk: 497.62, status: "filled", order: "48011236", fill: 156.42 },
      { account: "exness", orderType: "sell_limit", lots: 0.69, risk: 247.02, status: "filled", order: "9874410", fill: 156.42 },
      { account: "icmarkets", orderType: "sell_limit", lots: 0.27, risk: 96.66, status: "filled", order: "7691832", fill: 156.42 },
    ],
  },
  {
    id: "s-1042",
    minutesAgo: 8 * 24 * 60 + 300,
    symbol: "XAUUSD",
    timeframe: "1H",
    direction: "long",
    digits: 2,
    levels: { entry: 3928.58, stopLoss: 3909.6, takeProfit: 4071.94 },
    image: "/hero/chart-long.jpg",
    executions: [
      { account: "ftmo", orderType: "buy_limit", lots: 0.26, risk: 493.48, status: "filled", order: "47990154", fill: 3928.58 },
      { account: "exness", orderType: "buy_limit", lots: 0.13, risk: 246.74, status: "filled", order: "9861207", fill: 3928.58 },
      {
        account: "icmarkets",
        orderType: "buy_limit",
        lots: 0.05,
        risk: 94.9,
        status: "unconfirmed",
        error: { code: "TIMEOUT", message: "The order timed out and Trill couldn't confirm it at the broker." },
      },
    ],
  },
];

function sampleSignals(now: Date, accounts: AccountView[]): SignalView[] {
  const byId = new Map(accounts.map((a) => [a.account.id, a]));
  return SIGNALS.map((s) => {
    const createdAt = new Date(now.getTime() - s.minutesAgo * 60_000).toISOString();
    const signal: Signal = {
      id: s.id,
      userId: USER_ID,
      direction: s.direction,
      symbol: s.symbol,
      levels: s.levels,
      imageKey: s.image ?? "",
      rawParse: s.readLevels ?? s.levels,
      wasEdited: Boolean(s.readLevels),
      idempotencyKey: `idem-${s.id}`,
      status: "completed",
      accountIds: s.executions.map((e) => e.account),
      createdAt,
    };
    const executions: ExecutionView[] = s.executions.map((e, i) => {
      const owner = byId.get(e.account);
      const execution: Execution = {
        id: `${s.id}-e${i + 1}`,
        signalId: s.id,
        accountId: e.account,
        orderType: e.orderType,
        lotSize: e.lots,
        riskAmount: e.risk,
        status: e.status,
        code: e.skip
          ? { kind: "skip", code: e.skip.code }
          : e.error
            ? { kind: "error", code: e.error.code }
            : null,
        message: e.skip ? formatSkipReason(e.skip.code, e.skip.values) : (e.error?.message ?? null),
        brokerOrderId: e.order ?? null,
        fillPrice: e.fill ?? null,
        clientId: `trill-${s.id}-${e.account}`,
        createdAt,
        updatedAt: createdAt,
      };
      return {
        ...execution,
        accountLabel: owner?.account.label ?? e.account,
        currency: owner?.currency ?? "USD",
      };
    });
    return {
      signal,
      timeframe: s.timeframe,
      priceDigits: s.digits,
      readLevels: s.readLevels ?? null,
      imageUrl: s.image ?? null,
      executions,
    };
  });
}

export function buildSampleData(now: Date, scenario: SampleScenario): AppData {
  if (scenario === "new") {
    return {
      now,
      accounts: [],
      signals: [],
      plan: { planId: "free", signalsUsed: 0, accountsUsed: 0 },
    };
  }

  const accounts = sampleAccounts();
  const signals = sampleSignals(now, accounts);
  const planId = "pro";
  const periodStart = signalPeriodStart(PLANS[planId].limits.signalPeriod, now);
  const signalsUsed = periodStart
    ? signals.filter((s) => new Date(s.signal.createdAt) >= periodStart).length
    : signals.length;

  return {
    now,
    accounts,
    signals,
    plan: { planId, signalsUsed, accountsUsed: accounts.length },
  };
}
