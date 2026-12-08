import "server-only";
import { hasDatabase } from "@/lib/db";
import { getBroker } from "./brokers";
import { processJob } from "./process";
import { claimJobs, dbJobStore, nextDueAt } from "./store";

/**
 * The worker loop. There is no always-on worker process yet (backend-foundations: it joins
 * later), so the queue is drained on demand, in the server process that asked:
 * - Execute and Retry start it with `after()`, once their answer has gone to the browser;
 * - a signal's page that is waiting on orders starts it when it finds a job due (in case the
 *   process that queued it has stopped);
 * - instrumentation.ts starts it once when the server starts, for jobs left from before.
 *
 * It runs while jobs are in flight (sleeping until the next falls due) and stops when none are,
 * so the database isn't polled while nothing is happening (Neon bills while it is awake). Two
 * loops, in one process or two, are safe: jobs are claimed with a lease.
 */

const BATCH = 10;
/** One drain stops after this; jobs still in flight are picked up by the next. */
const MAX_RUN_MS = 10 * 60_000;
const MAX_SLEEP_MS = 5_000;
const MIN_SLEEP_MS = 200;

interface QueueState {
  running: Promise<void> | null;
  /** Work was added while the loop ran; look again before stopping. */
  again: boolean;
}

const holder = globalThis as unknown as { __trillQueue?: QueueState };

function log(event: string, fields: Record<string, unknown>) {
  console.log(JSON.stringify({ event, ...fields }));
}

/** Processes every job that is or falls due, then resolves. A second call joins the running one. */
export function drainQueue(): Promise<void> {
  const broker = getBroker();
  if (!broker || !hasDatabase()) return Promise.resolve();
  const state = (holder.__trillQueue ??= { running: null, again: false });
  if (state.running) {
    state.again = true;
    return state.running;
  }
  state.again = false;
  state.running = (async () => {
    const started = Date.now();
    try {
      while (Date.now() - started < MAX_RUN_MS) {
        state.again = false;
        const jobs = await claimJobs(BATCH);
        if (jobs.length > 0) {
          await Promise.all(
            jobs.map((job) =>
              processJob(job, { store: dbJobStore, broker, log }).catch((error: unknown) => {
                // The job keeps its lease; once it lapses the job is taken again and checked.
                log("execution_job_error", { executionId: job.id, message: String(error).slice(0, 300) });
              }),
            ),
          );
          continue;
        }
        const next = await nextDueAt();
        if (!next) {
          if (state.again) continue;
          return;
        }
        const wait = Math.min(Math.max(next.getTime() - Date.now(), MIN_SLEEP_MS), MAX_SLEEP_MS);
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    } catch (error) {
      log("execution_queue_error", { message: String(error).slice(0, 300) });
    } finally {
      state.running = null;
    }
  })();
  return state.running;
}
