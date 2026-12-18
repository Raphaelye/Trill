import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { RiskSettings, TradingAccount } from "@/lib/domain/accounts";
import type { BrokerAccount } from "@/lib/execution/broker";
import type { AccountView } from "./types";

/** Reading the signed-in trader's accounts from the database (PRD §10 trading_accounts). */

export type AccountRow = typeof schema.tradingAccounts.$inferSelect;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Account IDs come from URLs and the browser: check the shape before Postgres sees it. */
export function isAccountId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export async function accountRows(userId: string): Promise<AccountRow[]> {
  return db()
    .select()
    .from(schema.tradingAccounts)
    .where(eq(schema.tradingAccounts.userId, userId))
    .orderBy(asc(schema.tradingAccounts.createdAt));
}

/** One of this user's accounts; null for anyone else's, however the ID was obtained. */
export async function ownedAccountRow(userId: string, accountId: unknown): Promise<AccountRow | null> {
  if (!isAccountId(accountId)) return null;
  const [row] = await db()
    .select()
    .from(schema.tradingAccounts)
    .where(and(eq(schema.tradingAccounts.id, accountId), eq(schema.tradingAccounts.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** One of the account's orders is still being sent to its broker. */
export async function hasOrderOnItsWay(accountId: string): Promise<boolean> {
  const { accountId: account, status, id } = schema.executions;
  const found = await db()
    .select({ id })
    .from(schema.executions)
    .where(and(eq(account, accountId), inArray(status, ["queued", "placing", "delayed"])))
    .limit(1);
  return found.length > 0;
}

function riskFrom(row: AccountRow): RiskSettings {
  return {
    riskPct: row.riskPct,
    maxDailyLoss: { unit: row.maxDailyLossUnit, value: row.maxDailyLossValue },
    maxOpenTrades: row.maxOpenTrades,
    allowedSymbols: row.allowedSymbols,
    minRiskReward: row.minRiskReward,
    maxLot: row.maxLot,
    driftTolerance: row.driftTolerance,
    symbolMap: row.symbolMap,
  };
}

export function toAccountView(row: AccountRow): AccountView {
  const account: TradingAccount = {
    id: row.id,
    userId: row.userId,
    metaapiAccountId: row.metaapiAccountId ?? "",
    label: row.label,
    broker: row.broker ?? "",
    server: row.server,
    platform: row.platform,
    risk: riskFrom(row),
    brokerSymbols: row.brokerSymbols,
    enabled: row.enabled,
    status: row.status,
  };
  const live = row.status === "online" && row.balance != null && row.currency != null;
  return {
    account,
    snapshot: live
      ? {
          balance: row.balance as number,
          equity: row.equity ?? (row.balance as number),
          freeMargin: row.freeMargin ?? (row.balance as number),
          currency: row.currency as string,
        }
      : null,
    lastKnownBalance: row.balance,
    currency: row.currency ?? "",
    isDemo: row.isDemo,
    neverConnectedSince: row.connectedAt ? null : row.createdAt,
    statusReason: row.statusReason,
    // Read live from MetaApi where it matters (the confirmation screen, Execute, the worker).
    openTrades: null,
    dailyLossPct: null,
  };
}

/** The account as the broker connection needs it (lib/execution/broker.ts). */
export function brokerAccountOf(row: AccountRow): BrokerAccount {
  return {
    id: row.id,
    metaapiAccountId: row.metaapiAccountId,
    region: row.region,
    status: row.status,
    balance: row.balance,
    freeMargin: row.freeMargin,
    currency: row.currency,
  };
}
