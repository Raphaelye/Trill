import "server-only";
import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db, hasDatabase, schema } from "@/lib/db";
import { PLAN_IDS, PLANS } from "@/lib/domain/plans";
import { hasMetaApi, undeployAccount } from "@/lib/metaapi/api";

/**
 * Stops accounts that were started for a signal once their time is up (PRD §16): on plans that
 * connect on demand, an account runs from the moment its trader begins a signal until
 * IDLE_DISCONNECT_HOURS after the last one (keep_deployed_until), then MetaApi bills only the small
 * idle rate. Never while one of its orders is still on its way.
 *
 * Runs every few minutes inside the server (instrumentation.ts). TODO(worker): a scheduled job
 * once Trill runs on hosting where the server process doesn't stay up.
 */

const ON_DEMAND = PLAN_IDS.filter((id) => PLANS[id].connection === "on-demand");
const EVERY_MS = 5 * 60_000;

export async function stopIdleAccounts(now = new Date()): Promise<number> {
  if (!hasDatabase() || !hasMetaApi()) return 0;
  const due = await db()
    .select({ id: schema.tradingAccounts.id, metaapiAccountId: schema.tradingAccounts.metaapiAccountId, status: schema.tradingAccounts.status })
    .from(schema.tradingAccounts)
    .innerJoin(schema.users, eq(schema.users.id, schema.tradingAccounts.userId))
    .where(
      and(
        inArray(schema.users.plan, ON_DEMAND),
        inArray(schema.tradingAccounts.status, ["online", "connecting"]),
        isNotNull(schema.tradingAccounts.metaapiAccountId),
        lt(schema.tradingAccounts.keepDeployedUntil, now),
        sql`not exists (
          select 1 from executions e
          where e.account_id = ${schema.tradingAccounts.id} and e.status in ('queued', 'placing', 'delayed')
        )`,
      ),
    );

  let stopped = 0;
  for (const row of due) {
    try {
      await undeployAccount(row.metaapiAccountId as string);
    } catch (error) {
      console.error(JSON.stringify({ event: "account_idle_stop_error", accountId: row.id, message: String(error).slice(0, 300) }));
      continue;
    }
    await db()
      .update(schema.tradingAccounts)
      .set({ status: "idle", keepDeployedUntil: null, statusReason: null })
      .where(and(eq(schema.tradingAccounts.id, row.id), eq(schema.tradingAccounts.status, row.status)));
    stopped++;
    console.info(JSON.stringify({ event: "account_idle_stopped", accountId: row.id }));
  }
  return stopped;
}

const holder = globalThis as unknown as { __trillUpkeep?: ReturnType<typeof setInterval> };

/** Starts the check once per server process (module reloads in development included). */
export function startAccountUpkeep(): void {
  if (holder.__trillUpkeep) return;
  const run = () =>
    void stopIdleAccounts().catch((error: unknown) =>
      console.error(JSON.stringify({ event: "account_upkeep_error", message: String(error).slice(0, 300) })),
    );
  holder.__trillUpkeep = setInterval(run, EVERY_MS);
  holder.__trillUpkeep.unref?.();
  run();
}
