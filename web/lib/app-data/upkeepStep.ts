import type { ConnectionStatus } from "@/lib/domain/accounts";
import { CONNECT_TIMEOUT_MS, REASON, type MetaApiState } from "@/lib/metaapi/status";

/**
 * What the server's regular check does with one account, from what Trill has saved and what MetaApi
 * says. Pure; lib/app-data/accountUpkeep.ts carries it out.
 */

/** Starts in a row that may fail before Trill leaves it to the trader's "Try again". */
export const MAX_START_TRIES = 3;
/** How long after a failed start the next one waits. */
export const RETRY_START_AFTER_MS = 10 * 60_000;

/**
 * - check: ask how it's doing and save the answer (settleAccount).
 * - start, stop: on MetaApi.
 * - remove: from MetaApi and from Trill, for good.
 */
export type UpkeepStep = "none" | "check" | "start" | "stop" | "remove";

export interface UpkeepInput {
  status: ConnectionStatus;
  statusReason: string | null;
  deployedAt: Date | null;
  startFailures: number;
  /** What MetaApi has it as; null when MetaApi doesn't have it. */
  state: MetaApiState | null;
  /** Whether it should be running now (lib/domain/hosting.ts). */
  wanted: boolean;
  /** A free trial's account unused for too long to keep (trialAccountExpired). */
  expired: boolean;
  /** One of its orders is still on its way to the broker. */
  busy: boolean;
  now: Date;
}

export function upkeepStep(input: UpkeepInput): UpkeepStep {
  const { status, statusReason, deployedAt, startFailures, state, wanted, expired, busy, now } = input;
  if (expired && !busy) return "remove";
  // MetaApi bills for it.
  const running = state === "DEPLOYED" || state === "DEPLOYING";

  switch (status) {
    case "connecting":
      // Left alone until it connects or times out, also when nobody has its page open. Checking
      // then stops it if it was started only to see that it works.
      return "check";

    case "online":
      return running && !wanted && !busy ? "stop" : "check";

    case "idle":
      // Running all the same: the request to stop it was lost.
      if (running && !wanted) return "stop";
      // On its way down; MetaApi gets to finish that first.
      if (!wanted || state === "UNDEPLOYING") return "none";
      return state === null ? "check" : "start";

    case "offline": {
      // MetaApi keeps retrying the broker, and billing. Not worth it for a trader who is away.
      if (running) return statusReason === REASON.lostBroker && !wanted && !busy ? "stop" : "check";
      const failedAt = (deployedAt?.getTime() ?? 0) + CONNECT_TIMEOUT_MS;
      const retry =
        wanted &&
        statusReason === REASON.notStarted &&
        startFailures < MAX_START_TRIES &&
        now.getTime() - failedAt >= RETRY_START_AFTER_MS;
      return retry ? "start" : "none";
    }

    case "auth_failed":
      // Every further login attempt is refused too, and MetaApi can charge for those.
      return running ? "stop" : "none";
  }
}
