import type { TradingAccount } from "@/lib/domain/accounts";
import type { Direction } from "@/lib/domain/direction";
import type { ExecutionStatus, OrderType } from "@/lib/domain/executions";
import type { PriceLevels } from "@/lib/domain/signals";
import { brokerSymbolFor } from "@/lib/domain/symbols";
import { BrokerUnavailableError, type Broker, type BrokerAccount, type FoundOrder } from "./broker";
import { decideOrder } from "./decide";
import {
  afterPlacing,
  beforeSending,
  failed,
  skipped,
  unknownOutcome,
  whileUnavailable,
  type JobUpdate,
} from "./outcome";

/**
 * One job: one signal's order for one account (PRD §6.9). The worker takes a job with a lease
 * (lib/execution/store.ts), re-checks the account, writes `sentAt`, sends, and records what came
 * back. Every write carries the lease, so a worker that lost its job can't overwrite another's.
 *
 * The rule that matters most: once `sentAt` is written an order may exist, so a lost answer, a
 * worker that stopped mid-send, or a retry of an unconfirmed order first looks the order up by
 * its clientId, and never sends a second one on a guess (PRD §9.3).
 */

/** A job as the worker took it. */
export interface ClaimedJob {
  id: string;
  leaseId: string;
  /** Its status before this claim. "placing" means a worker stopped partway through it. */
  prior: ExecutionStatus;
  /** Times taken, this one included. */
  attempts: number;
  queuedAt: Date;
  /** When an order last went to the broker for it; null if none can exist. */
  sentAt: Date | null;
  clientId: string;
  orderType: OrderType;
  signalId: string;
  accountId: string | null;
}

export interface JobContext {
  userId: string;
  /** Pause all execution (PRD §6.11), read now, not when the trader confirmed. */
  paused: boolean;
  direction: Direction;
  symbol: string;
  levels: PriceLevels;
  /** Null once the account has been deleted. */
  account: { settings: TradingAccount; broker: BrokerAccount } | null;
}

export interface SentFigures {
  brokerSymbol: string;
  lotSize: number;
  riskAmount: number;
  /** The balance the risk was sized on, so analytics can show risk as a share of it. */
  balanceAtSend: number;
}

/** The database side of a job. Each write returns false when the lease has been lost. */
export interface JobStore {
  context(job: ClaimedJob): Promise<JobContext | null>;
  markSent(job: ClaimedJob, figures: SentFigures): Promise<boolean>;
  finish(job: ClaimedJob, update: JobUpdate): Promise<boolean>;
  /** Marks the signal completed once none of its jobs is left in flight. */
  settleSignal(signalId: string): Promise<void>;
}

export interface ProcessDeps {
  store: JobStore;
  broker: Broker;
  now?: () => Date;
  /** How long to wait for the broker before treating an answer as lost. */
  timeoutMs?: number;
  log?: (event: string, fields: Record<string, unknown>) => void;
}

/** Placing an order may take a while at a busy broker; past this its answer counts as lost. */
export const PLACE_TIMEOUT_MS = 25_000;
/** Account and symbol reads, before anything is sent. */
export const READ_TIMEOUT_MS = 15_000;

class TimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`No answer within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function processJob(job: ClaimedJob, deps: ProcessDeps): Promise<void> {
  const { store, broker } = deps;
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? (() => {});
  const placeTimeout = deps.timeoutMs ?? PLACE_TIMEOUT_MS;
  const readTimeout = Math.min(placeTimeout, READ_TIMEOUT_MS);

  const finish = async (update: JobUpdate) => {
    const saved = await store.finish(job, update);
    if (!saved) {
      log("execution_lease_lost", { executionId: job.id, wanted: update.status });
      return;
    }
    log("execution_step", {
      executionId: job.id,
      attempt: job.attempts,
      outcome: update.status,
      code: update.kind === "finish" ? (update.code?.code ?? null) : null,
    });
    if (update.kind === "finish") await store.settleSignal(job.signalId);
  };

  const context = await store.context(job);
  if (!context) return;
  const account = context.account;

  /** Looks the order up by clientId; undefined when the broker couldn't be asked. */
  const lookUp = async (): Promise<FoundOrder | null | undefined> => {
    if (!account) return undefined;
    try {
      return await withTimeout(broker.findOrder(account.broker, job.clientId), readTimeout);
    } catch (error) {
      log("execution_lookup_error", { executionId: job.id, message: String(error).slice(0, 200) });
      return undefined;
    }
  };

  if (job.sentAt) {
    const found = await lookUp();
    if (found) return finish(unknownOutcome(found));
    // A worker stopped after sending: what it sent is unknown, and the trader decides.
    if (job.prior === "placing" || found === undefined) return finish(unknownOutcome(found));
    // A retry of an unconfirmed order, and the broker has none: sending one now is safe.
  }

  if (context.paused) return finish(skipped("EXECUTION_PAUSED"));
  if (!account) return finish(failed("ACCOUNT_REMOVED", "This account was removed before the order was sent.", false));

  const stop = beforeSending(job, now());
  if (stop) return finish(stop);

  let settings = account.settings;
  let state;
  let market = null;
  try {
    state = await withTimeout(broker.accountState(account.broker), readTimeout);
    // Never online since its symbols were read: ask the broker for its list now.
    if (state.connected && !settings.brokerSymbols?.length && !settings.risk.symbolMap[context.symbol] && broker.symbols) {
      settings = { ...settings, brokerSymbols: await withTimeout(broker.symbols(account.broker), readTimeout) };
    }
    const brokerSymbol = brokerSymbolFor(context.symbol, settings.risk.symbolMap, settings.brokerSymbols);
    if (brokerSymbol && state.connected) {
      market = await withTimeout(broker.market(account.broker, context.symbol, brokerSymbol), readTimeout);
    }
  } catch (error) {
    log("execution_broker_read_error", { executionId: job.id, message: String(error).slice(0, 200) });
    return finish(whileUnavailable(job, now()));
  }

  const decision = decideOrder({
    direction: context.direction,
    symbol: context.symbol,
    levels: context.levels,
    orderType: job.orderType,
    account: settings,
    state,
    market,
    clientId: job.clientId,
  });
  if (decision.kind === "skip") return finish(skipped(decision.code, decision.values));

  if (broker.requiredMargin) {
    try {
      const margin = await withTimeout(broker.requiredMargin(account.broker, decision.order), readTimeout);
      if (margin != null && margin > state.freeMargin) return finish(skipped("INSUFFICIENT_MARGIN"));
    } catch (error) {
      log("execution_margin_error", { executionId: job.id, message: String(error).slice(0, 200) });
      return finish(whileUnavailable(job, now()));
    }
  }

  // From here an order may exist at the broker.
  const sent = await store.markSent(job, {
    brokerSymbol: decision.order.brokerSymbol,
    lotSize: decision.lots,
    riskAmount: decision.riskAmount,
    balanceAtSend: state.balance,
  });
  if (!sent) {
    log("execution_lease_lost", { executionId: job.id, wanted: "send" });
    return;
  }

  let result;
  try {
    result = await withTimeout(broker.placeOrder(account.broker, decision.order), placeTimeout);
  } catch (error) {
    if (error instanceof BrokerUnavailableError) return finish(whileUnavailable(job, now()));
    log("execution_unknown_outcome", { executionId: job.id, message: String(error).slice(0, 200) });
    return finish(unknownOutcome(await lookUp()));
  }
  return finish(afterPlacing(result, job, now()));
}
