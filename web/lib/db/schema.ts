import { sql } from "drizzle-orm";
// Relative, not "@/": drizzle-kit loads this file outside Next and the tsconfig paths.
import type { ReadLevels } from "../domain/signals";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Trill's database (PRD §10), on Neon Postgres. Column names are snake_case in the database
 * (drizzle `casing: "snake_case"`), camelCase here, matching the types in lib/domain.
 *
 * Change a table here, then `npm run db:generate` writes the SQL migration into drizzle/ and
 * `npm run db:migrate` applies it. Never edit a migration that has been applied.
 */

export const planId = pgEnum("plan_id", ["trial", "pro", "premium"]);
export const platform = pgEnum("platform", ["mt4", "mt5"]);
export const connectionStatus = pgEnum("connection_status", ["online", "connecting", "idle", "offline", "auth_failed"]);
export const lossLimitUnit = pgEnum("loss_limit_unit", ["percent", "amount"]);
export const direction = pgEnum("direction", ["long", "short"]);
export const signalStatus = pgEnum("signal_status", ["draft", "executing", "completed"]);
export const orderType = pgEnum("order_type", ["market", "buy_limit", "buy_stop", "sell_limit", "sell_stop"]);
export const executionStatus = pgEnum("execution_status", [
  "queued",
  "placing",
  "placed",
  "filled",
  "skipped",
  "failed",
  "delayed",
  "unconfirmed",
]);
export const executionCodeKind = pgEnum("execution_code_kind", ["skip", "error"]);
/** Where an order that reached the broker stands (lib/domain/trades.ts). */
export const tradeState = pgEnum("trade_state", ["pending", "open", "closed", "unfilled"]);
export const closeReason = pgEnum("close_reason", ["take_profit", "stop_loss", "trader", "stop_out", "other"]);

/** Prices to 10 decimal places: exact, unlike floats, for any symbol's precision. */
const price = () => numeric({ precision: 20, scale: 10, mode: "number" });
/** Money in the account currency. */
const money = () => numeric({ precision: 18, scale: 2, mode: "number" });
const lots = () => numeric({ precision: 12, scale: 2, mode: "number" });
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * One row per Clerk user, created on their first signed-in visit. Clerk keeps the identity,
 * sessions and two-step verification; this keeps what Trill needs alongside it.
 */
export const users = pgTable("users", {
  /** Clerk's user ID ("user_…"). */
  id: text().primaryKey(),
  email: text().notNull(),
  plan: planId().notNull().default("trial"),
  /** When the free trial's days began: the first time an account reached its broker (lib/domain/trial.ts). */
  trialStartedAt: timestamp({ withTimezone: true }),
  /** Pause all execution (PRD §6.11): the worker places nothing for this user while true. */
  executionPaused: boolean().notNull().default(false),
  /**
   * When they last used Trill, to the nearest 10 minutes. Accounts on trading-week plans stop
   * once this is UNUSED_STOP_DAYS of open markets ago (lib/domain/hosting.ts).
   */
  lastActiveAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Connected MT4/MT5 accounts and their risk rules (PRD §6.2, §6.3). Never a broker password. */
export const tradingAccounts = pgTable(
  "trading_accounts",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Set once MetaApi has provisioned the account; the password went to MetaApi only. */
    metaapiAccountId: text().unique(),
    label: text().notNull(),
    /** The MetaTrader login number. Not a secret; it finds the account on MetaApi again. */
    login: text().notNull(),
    /** The broker's company name, as MetaApi reports it once connected. */
    broker: text(),
    server: text().notNull(),
    platform: platform().notNull(),
    /** MetaApi region the account runs in; it picks the trading API's address. */
    region: text(),
    isDemo: boolean().notNull().default(false),
    /** The account currency, as MetaApi reports it. */
    currency: text(),
    /** Figures last read from MetaApi; live while online, last known while idle. */
    balance: money(),
    equity: money(),
    freeMargin: money(),
    figuresAt: timestamp({ withTimezone: true }),
    /** When the account was last started on MetaApi, and when it last reached the broker after that. */
    deployedAt: timestamp({ withTimezone: true }),
    connectedAt: timestamp({ withTimezone: true }),
    /** Why the account is offline, in words for the trader; null otherwise. */
    statusReason: text(),
    riskPct: numeric({ precision: 5, scale: 2, mode: "number" }).notNull().default(1),
    maxDailyLossUnit: lossLimitUnit().notNull().default("percent"),
    maxDailyLossValue: money().notNull().default(3),
    maxOpenTrades: integer().notNull().default(5),
    allowedSymbols: text().array().notNull().default(sql`'{}'::text[]`),
    minRiskReward: numeric({ precision: 6, scale: 2, mode: "number" }).notNull().default(1),
    maxLot: lots(),
    driftTolerance: jsonb().$type<Record<string, number>>().notNull().default({}),
    symbolMap: jsonb().$type<Record<string, string>>().notNull().default({}),
    /**
     * Every symbol name the broker offers this account, e.g. "XAUUSDm", read from MetaApi while
     * the account is online and kept, so symbols resolve while it is idle (lib/domain/symbols.ts).
     */
    brokerSymbols: text().array().notNull().default(sql`'{}'::text[]`),
    brokerSymbolsAt: timestamp({ withTimezone: true }),
    /**
     * A signal needs the account running until then, whatever its plan's hours are (PRD §16,
     * IDLE_DISCONNECT_HOURS; lib/domain/hosting.ts). Null when no signal has asked for it.
     */
    keepDeployedUntil: timestamp({ withTimezone: true }),
    /** Starts in a row that never connected; Trill stops retrying by itself after a few. */
    startFailures: integer().notNull().default(0),
    enabled: boolean().notNull().default(true),
    status: connectionStatus().notNull().default("connecting"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
);

/**
 * Every trading account ever connected, as a hash of its login and server, with who connected it
 * first: one free trial per trading account (lib/app-data/trial.ts). Outlives the account and its
 * user on purpose, so deleting either doesn't earn another trial; hence no foreign key.
 */
export const accountFingerprints = pgTable(
  "account_fingerprints",
  {
    fingerprint: text().primaryKey(),
    userId: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

/** One chart turned into levels and confirmed by the trader (PRD §6.4–§6.8). */
export const signals = pgTable(
  "signals",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    direction: direction().notNull(),
    symbol: text().notNull(),
    entry: price().notNull(),
    stopLoss: price().notNull(),
    takeProfit: price().notNull(),
    timeframe: text(),
    /** Decimal places the symbol is quoted to, for showing the levels as they were. */
    priceDigits: integer().notNull(),
    /** Private storage key of the chart image; null until image storage exists. */
    imageKey: text(),
    /** The chart reader's answer exactly as returned, to measure how often traders correct it. */
    rawParse: jsonb(),
    /** What the reader read, as numbers (null where it couldn't), so the signal's page marks edits. */
    readLevels: jsonb().$type<ReadLevels>(),
    wasEdited: boolean().notNull().default(false),
    /** The trader's own note on the trade, written in History › Analytics (Premium). */
    note: text(),
    noteUpdatedAt: timestamp({ withTimezone: true }),
    /** Generated on Confirm; a repeat is rejected as DUPLICATE_SIGNAL (PRD §6.8, §9.3). */
    idempotencyKey: text().notNull().unique(),
    status: signalStatus().notNull().default("draft"),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
);

/** The accounts the trader ticked for a signal. */
export const signalAccounts = pgTable(
  "signal_accounts",
  {
    signalId: uuid()
      .notNull()
      .references(() => signals.id, { onDelete: "cascade" }),
    accountId: uuid()
      .notNull()
      .references(() => tradingAccounts.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.signalId, t.accountId] })],
);

/** One order attempt per ticked account (PRD §6.9, §9.3). */
export const executions = pgTable(
  "executions",
  {
    id: uuid().primaryKey().defaultRandom(),
    signalId: uuid()
      .notNull()
      .references(() => signals.id, { onDelete: "cascade" }),
    /** Null once the account is deleted; the label below keeps the history readable (PRD §6.2). */
    accountId: uuid().references(() => tradingAccounts.id, { onDelete: "set null" }),
    accountLabel: text().notNull(),
    currency: text().notNull(),
    orderType: orderType().notNull(),
    lotSize: lots().notNull().default(0),
    /** Recalculated on the server at run time; the client is never trusted for it. */
    riskAmount: money().notNull().default(0),
    /** The account's balance as the order went out, so risk can be shown as a share of it. */
    balanceAtSend: money(),
    status: executionStatus().notNull().default("queued"),
    /** skip_or_error_code: a skip reason, or the broker's code for a failure. */
    codeKind: executionCodeKind(),
    code: text(),
    message: text(),
    brokerOrderId: text(),
    fillPrice: price(),
    /** Written on the broker order, to reconcile after a timeout without duplicating it. */
    clientId: text().notNull().unique(),
    /** The broker's own name for the symbol the order went out on, e.g. "XAUUSDm". */
    brokerSymbol: text(),
    /** A failed order the trader may send again from the signal's page (PRD §6.10, §9.3). */
    retryable: boolean().notNull().default(false),

    // The queue (PRD §6.9, §11). Each execution is its own job, taken by the worker with
    // FOR UPDATE SKIP LOCKED, so no second service is needed (lib/execution/store.ts).
    /** When the order was queued, on Execute or on Retry. One left too long isn't sent at all. */
    queuedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** The earliest the worker may take the job: later after a requote, a busy broker or an outage. */
    runAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    attempts: integer().notNull().default(0),
    /** The worker holding the job and until when. A lapsed lease is taken again; every write checks the lease. */
    leaseId: text(),
    lockedUntil: timestamp({ withTimezone: true }),
    /**
     * Set just before the order goes to the broker. From then on an order may exist, so a lost
     * answer is reconciled by clientId and never sent again blindly (PRD §9.3).
     */
    sentAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.signalId), index().on(t.status, t.runAt)],
);

/**
 * How each order Trill placed ended at the broker, read back from its MetaTrader position by the
 * upkeep loop (lib/app-data/tradeRecorder.ts). One row per execution that reached the broker;
 * trade analytics (Premium) is built from these. Trades opened by hand in MetaTrader are never
 * read: only positions that come from an order Trill sent.
 */
export const trades = pgTable(
  "trades",
  {
    executionId: uuid()
      .primaryKey()
      .references(() => executions.id, { onDelete: "cascade" }),
    /** The MetaTrader position; it takes the ticket of the order that opened it. */
    positionId: text(),
    state: tradeState().notNull().default("pending"),
    /** The account was a demo when the order went out: demo results never join live totals. */
    isDemo: boolean().notNull(),
    openedAt: timestamp({ withTimezone: true }),
    /** Average over the deals that opened the position. */
    openPrice: price(),
    volume: lots(),
    closedAt: timestamp({ withTimezone: true }),
    /** Average over the deals that closed it. */
    closePrice: price(),
    closeReason: closeReason(),
    /** Summed over the position's deals, in the account currency. */
    profit: money(),
    commission: money(),
    swap: money(),
    /** When the broker was last asked about it. */
    checkedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.state)],
);

/** Confirmations, edits and settings changes (PRD §6.11, §12). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** What happened, e.g. "execution.pause", "account.update". */
    action: text().notNull(),
    entity: text().notNull(),
    entityId: text(),
    before: jsonb(),
    after: jsonb(),
    ip: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
);
