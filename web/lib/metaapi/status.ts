import type { ConnectionStatus } from "@/lib/domain/accounts";

/**
 * Turns what MetaApi reports about an account into Trill's connection status, and its errors into
 * words for the trader. Pure, so it runs in tests and on either side; lib/metaapi/api.ts does the
 * calls.
 */

/** TradingAccount.state (MetaApi provisioning docs). DRAFT appears in the create response only. */
export type MetaApiState =
  | "CREATED"
  | "DRAFT"
  | "DEPLOYING"
  | "DEPLOYED"
  | "DEPLOY_FAILED"
  | "UNDEPLOYING"
  | "UNDEPLOYED"
  | "UNDEPLOY_FAILED"
  | "DELETING"
  | "DELETE_FAILED"
  | "REDEPLOY_FAILED";

export type MetaApiConnection = "CONNECTED" | "DISCONNECTED" | "DISCONNECTED_FROM_BROKER";

/**
 * How long a started account may take to reach its broker before Trill stops it. MetaApi bills
 * every hour it runs, and its terminal keeps retrying a login that can't succeed.
 *
 * Raised from 5 to 30 minutes on 2026-12-08, after two starts sat DISCONNECTED for the full 5: the
 * next one connected after 605 s (10 min), still DISCONNECTED, never DISCONNECTED_FROM_BROKER, until
 * then. Keep `account_connected`'s secondsToConnect (server log) in view before lowering it.
 */
export const CONNECT_TIMEOUT_MIN = 30;
export const CONNECT_TIMEOUT_MS = CONNECT_TIMEOUT_MIN * 60_000;

/**
 * Right after Trill starts an account, MetaApi may still report the run before: connected, when a
 * running account was restarted with a new password. A real start has never taken under 77 s.
 */
export const START_GRACE_MS = 30_000;
/** A restarted account goes down first, and one started just after a stop finishes stopping first. */
export const STOP_FIRST_MS = 3 * 60_000;

export interface StatusInput {
  state: MetaApiState;
  connectionStatus: MetaApiConnection;
  current: {
    status: ConnectionStatus;
    deployedAt: Date | null;
    connectedAt: Date | null;
  };
  now: Date;
}

export interface StatusDecision {
  status: ConnectionStatus;
  reason: string | null;
  /** Reached the broker for the first time since it was last started. */
  justConnected: boolean;
  /** Stop the account on MetaApi: it isn't going to connect. */
  undeploy: boolean;
}

/**
 * Why an account is offline, shown on its page. The account page offers "Try again" (start it
 * again) for every reason but `gone`.
 */
export const REASON = {
  /** MetaApi's terminal ran but never reached the broker (DISCONNECTED_FROM_BROKER). */
  timedOut: `MetaApi couldn't reach your broker within ${CONNECT_TIMEOUT_MIN} minutes, so Trill stopped trying.`,
  /**
   * Still DISCONNECTED: MetaApi's API server, its terminal, or the terminal's first login and
   * validation at the broker hasn't finished (MetaApi support, 2026-12-08: all of that reads as
   * DISCONNECTED). A start normally sits here a while: 605 s on the Exness trial server, 2026-12-08,
   * and another start never left it in 30 minutes. The message stays neutral about which step hung.
   */
  notStarted: `MetaApi didn't get this account running within ${CONNECT_TIMEOUT_MIN} minutes, so Trill stopped it. Try again in a few minutes.`,
  lostBroker: "MetaApi lost the connection to your broker and keeps retrying. Orders wait until it's back.",
  deployFailed: "MetaApi couldn't start this account.",
  stopped: "MetaApi stopped this account before Trill could use it.",
  gone: "MetaApi no longer has this account. Delete it and connect it again.",
} as const;

function connectedSinceDeploy(current: StatusInput["current"]): boolean {
  const { deployedAt, connectedAt } = current;
  if (!connectedAt) return false;
  return !deployedAt || connectedAt >= deployedAt;
}

export function decideStatus(input: StatusInput): StatusDecision {
  const { state, connectionStatus, current, now } = input;
  const keep = { status: current.status, reason: null, justConnected: false, undeploy: false };

  switch (state) {
    case "DEPLOYED":
    case "DEPLOYING":
    case "CREATED":
    case "DRAFT": {
      // Trill asked MetaApi to stop it and MetaApi hasn't caught up yet. Trill sets the status
      // to "connecting" itself when it starts an account again.
      if (current.status === "idle") return keep;
      if (state === "DEPLOYED" && connectionStatus === "CONNECTED") {
        const sinceStart = now.getTime() - (current.deployedAt?.getTime() ?? 0);
        if (current.status === "connecting" && sinceStart < START_GRACE_MS) return keep;
        return { status: "online", reason: null, justConnected: !connectedSinceDeploy(current), undeploy: false };
      }
      if (connectedSinceDeploy(current)) {
        return { status: "offline", reason: REASON.lostBroker, justConnected: false, undeploy: false };
      }
      const startedAt = current.deployedAt?.getTime() ?? now.getTime();
      if (now.getTime() - startedAt > CONNECT_TIMEOUT_MS) {
        const reason = connectionStatus === "DISCONNECTED_FROM_BROKER" ? REASON.timedOut : REASON.notStarted;
        return { status: "offline", reason, justConnected: false, undeploy: true };
      }
      return { status: "connecting", reason: null, justConnected: false, undeploy: false };
    }
    case "DEPLOY_FAILED":
    case "REDEPLOY_FAILED":
      return { status: "offline", reason: REASON.deployFailed, justConnected: false, undeploy: false };
    case "UNDEPLOYING":
    case "UNDEPLOYED": {
      // Trill stopped it: to save cost (idle) or because it couldn't connect (offline, kept).
      if (current.status === "idle" || current.status === "offline" || current.status === "auth_failed") return keep;
      // Trill has just started it and MetaApi hasn't caught up, or is stopping it first.
      const startedAt = current.deployedAt?.getTime() ?? 0;
      if (current.status === "connecting" && now.getTime() - startedAt < STOP_FIRST_MS) return keep;
      // Connecting or online, and Trill didn't stop it: MetaApi did, for example when the MetaApi
      // balance ran out.
      return { status: "offline", reason: REASON.stopped, justConnected: false, undeploy: false };
    }
    default:
      // UNDEPLOY_FAILED and the DELETE states: nothing the trader can act on; keep what we had.
      return keep;
  }
}

/** MetaApi's error body (provisioning and client API). `details` is a code string or an object. */
export interface MetaApiErrorBody {
  id?: number;
  error?: string;
  message?: string;
  details?: unknown;
  metadata?: { recommendedRetryTime?: string };
}

export type ConnectField = "login" | "password" | "server";

export interface ConnectFailure {
  message: string;
  /** The field to put the message under; null shows it above the button. */
  field: ConnectField | null;
  /** Server names MetaApi suggests for E_SRV_NOT_FOUND. */
  suggestions: string[];
  /**
   * Trying the same details again won't help, and MetaApi charges for repeats ($0.105 each, PRD
   * §16), so the form won't send the same login, server and password twice.
   */
  permanent: boolean;
}

export function errorCode(body: MetaApiErrorBody | null): string | null {
  const details = body?.details;
  if (typeof details === "string") return details;
  if (details && typeof details === "object" && "code" in details && typeof details.code === "string") {
    return details.code;
  }
  return null;
}

/**
 * What MetaApi is busy with while it answers an add with 202: reading the broker server's
 * settings ("Automatic broker settings detection is in progress…", which took 2 minutes for the
 * first real account) or checking the login with the broker.
 */
export type AddStage = "settings" | "login";

export function addStage(body: MetaApiErrorBody | null): AddStage {
  return /settings detection/i.test(body?.message ?? "") ? "settings" : "login";
}

/**
 * MetaApi refused Trill itself rather than the trader's account: the token, its permissions, or
 * possibly an empty MetaApi balance (the exact answer for that isn't documented). Nothing the
 * trader can fix, so the server log says what MetaApi said.
 */
export function refusedTrill(httpStatus: number): boolean {
  return httpStatus === 401 || httpStatus === 402 || httpStatus === 403;
}

export const TRILL_REFUSED = "MetaApi refused Trill's request. This is on our side; try again later.";

const MAX_SUGGESTIONS = 6;

/** E_SRV_NOT_FOUND's serversByBrokers: { "IC Markets": ["ICMarketsSC-Demo", …] } or a plain list. */
export function serverSuggestions(body: MetaApiErrorBody | null): string[] {
  const details = body?.details;
  if (!details || typeof details !== "object" || !("serversByBrokers" in details)) return [];
  const byBroker = details.serversByBrokers;
  const lists = Array.isArray(byBroker) ? [byBroker] : byBroker && typeof byBroker === "object" ? Object.values(byBroker) : [];
  const names = lists.flatMap((list) => (Array.isArray(list) ? list : [])).filter((n): n is string => typeof n === "string");
  return [...new Set(names)].slice(0, MAX_SUGGESTIONS);
}

function failure(message: string, field: ConnectField | null, permanent: boolean, suggestions: string[] = []): ConnectFailure {
  return { message, field, permanent, suggestions };
}

/** The same for a new password on an account MetaApi already has, where only the password is typed. */
export function passwordFailure(httpStatus: number, body: MetaApiErrorBody | null, retryAfterSec: number | null): ConnectFailure {
  if (errorCode(body) === "E_AUTH") {
    return failure(
      "Your broker didn't accept this password. Check that it works in MetaTrader, and use the master password, not the investor one.",
      "password",
      true,
    );
  }
  const other = connectFailure(httpStatus, body, retryAfterSec);
  // There is no login or server field to put it under.
  return other.field === "password" ? other : { ...other, field: null };
}

/** What to tell the trader when MetaApi refuses to add an account. */
export function connectFailure(httpStatus: number, body: MetaApiErrorBody | null, retryAfterSec: number | null): ConnectFailure {
  switch (errorCode(body)) {
    case "E_AUTH":
      return failure(
        "Your broker didn't accept this login and password. Check both in MetaTrader's login window, and use the master password, not the investor one.",
        "password",
        true,
      );
    case "E_SRV_NOT_FOUND": {
      const suggestions = serverSuggestions(body);
      return failure(
        suggestions.length > 0
          ? "MetaApi couldn't find this server. Did you mean one of these?"
          : "MetaApi couldn't find this server. Copy its name exactly as MetaTrader's login window shows it.",
        "server",
        true,
        suggestions,
      );
    }
    case "E_SERVER_TIMEZONE":
      return failure("MetaApi couldn't read this server's settings. Try again in a few minutes.", "server", false);
    case "ERR_OTP_REQUIRED":
      return failure(
        "This account asks for a one-time code at login, which Trill can't enter. Turn the code off in MetaTrader, then connect again.",
        null,
        true,
      );
    case "E_PASSWORD_CHANGE_REQUIRED":
      return failure(
        "Your broker wants this account's password changed first. Change it in MetaTrader, then connect with the new one.",
        "password",
        true,
      );
    case "E_TRADING_ACCOUNT_DISABLED":
      return failure("Your broker has disabled this account. Ask them to enable it, then connect again.", null, true);
    case "E_NO_SYMBOLS":
      return failure("Your broker sent no symbols for this account, so Trill can't trade on it.", null, true);
    case "E_RESOURCE_SLOTS":
      return failure("This account needs more MetaApi capacity than Trill provides. Contact support.", null, true);
  }
  if (httpStatus === 202) return failure("MetaApi is still checking this login. Try again in a minute.", null, false);
  if (httpStatus === 429) {
    const minutes = Math.max(1, Math.ceil((retryAfterSec ?? 60) / 60));
    return failure(`Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`, null, false);
  }
  if (httpStatus === 400) {
    return failure(body?.message ? `MetaApi refused this account: ${body.message}` : "MetaApi refused this account.", null, true);
  }
  return failure("Trill couldn't reach MetaApi. Try again in a minute.", null, false);
}
