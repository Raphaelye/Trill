/**
 * Runs once when a Next.js server starts:
 * - orders left in the queue by a server that stopped (a deploy, a crash) are picked up, without
 *   waiting for someone to open their signal;
 * - accounts are started and stopped with the market week and their trader's use of Trill, and
 *   looked after in between, whether or not a page is open (accountUpkeep.ts).
 * Not awaited: the server must not wait on either before it answers requests.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL || !process.env.METAAPI_TOKEN) return;
  const [{ drainQueue }, { startAccountUpkeep }] = await Promise.all([
    import("@/lib/execution/runner"),
    import("@/lib/app-data/accountUpkeep"),
  ]);
  void drainQueue();
  startAccountUpkeep();
}
