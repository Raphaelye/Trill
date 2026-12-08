import "server-only";
import type { Platform } from "@/lib/domain/accounts";
import { addStage, type AddStage, type MetaApiConnection, type MetaApiErrorBody, type MetaApiState } from "./status";

/**
 * MetaApi over plain REST, for the Next.js server: adding, starting, stopping and removing
 * accounts (provisioning API). The trading API (figures, symbols, prices, orders) is in
 * ./trading.ts, on the same request helper. Docs: https://metaapi.cloud/docs/provisioning/
 *
 * Costs (PRD §16): adding an account $2.13 once, $0.08 every start, $0.013 an hour running.
 * Reads cost nothing. Broker passwords pass through `createAccount` and are never logged.
 */

const PROVISIONING = "https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai";
const TIMEOUT_MS = 20_000;
/** Creating waits on the broker login, so MetaApi may hold it longer before answering 202. */
const CREATE_TIMEOUT_MS = 45_000;

/**
 * Trill's orders carry this magic number, so MetaTrader and Trill can tell them from the
 * trader's own. Changing it later only affects new orders.
 */
export const TRILL_MAGIC = 870_455;

export class MetaApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: MetaApiErrorBody | null,
    readonly retryAfterSec: number | null,
  ) {
    super(`MetaApi ${status}${body?.error ? ` ${body.error}` : ""}${body?.message ? `: ${body.message}` : ""}`);
    this.name = "MetaApiError";
  }
}

export function hasMetaApi(): boolean {
  return Boolean(process.env.METAAPI_TOKEN);
}

function token(): string {
  const value = process.env.METAAPI_TOKEN;
  if (!value) throw new Error("METAAPI_TOKEN is not set. Add the MetaApi token to web/.env.local.");
  return value;
}

/** Seconds to wait, from Retry-After (seconds or a date) or the body's recommendedRetryTime. */
export function retryAfterSeconds(header: string | null, body: MetaApiErrorBody | null, now = Date.now()): number | null {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
    const at = Date.parse(header);
    if (Number.isFinite(at)) return Math.max(0, Math.round((at - now) / 1000));
  }
  const at = body?.metadata?.recommendedRetryTime ? Date.parse(body.metadata.recommendedRetryTime) : NaN;
  return Number.isFinite(at) ? Math.max(0, Math.round((at - now) / 1000)) : null;
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export interface RawResponse {
  status: number;
  body: unknown;
  retryAfterSec: number | null;
}

export async function request(
  url: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<RawResponse> {
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      "auth-token": token(),
      ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(init.timeoutMs ?? TIMEOUT_MS),
    cache: "no-store",
  });
  const body = await readBody(response);
  const retryAfterSec = retryAfterSeconds(response.headers.get("retry-after"), body as MetaApiErrorBody | null);
  return { status: response.status, body, retryAfterSec };
}

export function fail(result: RawResponse): never {
  throw new MetaApiError(result.status, (result.body as MetaApiErrorBody | null) ?? null, result.retryAfterSec);
}

export interface NewAccount {
  name: string;
  login: string;
  password: string;
  server: string;
  platform: Platform;
}

export type CreateResult =
  | { kind: "created"; id: string }
  /** MetaApi is still working on it: send the same request again, same transaction ID. */
  | { kind: "pending"; retryAfterSec: number; stage: AddStage };

/**
 * Adds the account and starts it; MetaApi checks the login with the broker before answering.
 * `transactionId` (32 characters) makes repeats safe: the same ID returns the first request's
 * outcome instead of adding the account twice.
 */
export async function createAccount(account: NewAccount, transactionId: string): Promise<CreateResult> {
  const result = await request(`${PROVISIONING}/users/current/accounts`, {
    method: "POST",
    headers: { "transaction-id": transactionId },
    timeoutMs: CREATE_TIMEOUT_MS,
    body: {
      name: account.name,
      login: account.login,
      password: account.password,
      server: account.server,
      platform: account.platform,
      magic: TRILL_MAGIC,
      // cloud-g2 is MetaApi's default and its cheaper, faster infrastructure; it only comes in
      // high reliability. Region is left to MetaApi (this token's regions: london).
      type: "cloud-g2",
      reliability: "high",
      metastatsApiEnabled: false,
      riskManagementApiEnabled: false,
    },
  });
  if (result.status === 201 || result.status === 200) {
    const id = (result.body as { id?: unknown } | null)?.id;
    if (typeof id !== "string") fail({ ...result, status: 502 });
    return { kind: "created", id };
  }
  if (result.status === 202) {
    return {
      kind: "pending",
      retryAfterSec: result.retryAfterSec ?? 10,
      stage: addStage(result.body as MetaApiErrorBody | null),
    };
  }
  fail(result);
}

export interface AccountState {
  state: MetaApiState;
  connectionStatus: MetaApiConnection;
  region: string | null;
}

/** null when MetaApi has no such account (deleted, or never added). */
export async function readAccount(id: string): Promise<AccountState | null> {
  const result = await request(`${PROVISIONING}/users/current/accounts/${encodeURIComponent(id)}`);
  if (result.status === 404) return null;
  if (result.status !== 200) fail(result);
  const body = result.body as { state?: MetaApiState; connectionStatus?: MetaApiConnection; region?: string };
  return {
    state: body.state ?? "CREATED",
    connectionStatus: body.connectionStatus ?? "DISCONNECTED",
    region: body.region ?? null,
  };
}

async function accountCommand(id: string, command: "deploy" | "undeploy"): Promise<void> {
  const result = await request(`${PROVISIONING}/users/current/accounts/${encodeURIComponent(id)}/${command}`, {
    method: "POST",
  });
  if (result.status !== 204 && result.status !== 200) fail(result);
}

/** Starts the account ($0.08, then hourly). Ignored by MetaApi when it is already running. */
export function deployAccount(id: string): Promise<void> {
  return accountCommand(id, "deploy");
}

/** Stops the account; MetaApi then bills only the small idle rate. */
export function undeployAccount(id: string): Promise<void> {
  return accountCommand(id, "undeploy");
}

/** Removes the account from MetaApi and stops it. Already gone counts as done. */
export async function removeAccount(id: string): Promise<void> {
  const result = await request(`${PROVISIONING}/users/current/accounts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (result.status !== 204 && result.status !== 200 && result.status !== 404) fail(result);
}

/**
 * MetaApi accounts with this exact login and server: the way back to an account whose adding
 * was interrupted before Trill heard its ID.
 */
export async function findAccounts(login: string, server: string): Promise<string[]> {
  const query = new URLSearchParams({ query: login, limit: "100" });
  const result = await request(`${PROVISIONING}/users/current/accounts?${query}`);
  if (result.status !== 200) fail(result);
  const list = Array.isArray(result.body) ? (result.body as { _id?: string; login?: string; server?: string }[]) : [];
  return list
    .filter((a) => String(a.login) === login && a.server === server && typeof a._id === "string")
    .map((a) => a._id as string);
}

let tradingHost: Promise<{ hostname: string; domain: string }> | null = null;

/** The trading API's address for a region: https://mt-client-api-v1.london.agiliumtrade.ai. */
export async function tradingApi(region: string): Promise<string> {
  tradingHost ??= request(`${PROVISIONING}/users/current/servers/mt-client-api`).then((result) => {
    const body = result.body as { hostname?: string; domain?: string } | null;
    if (result.status !== 200 || !body?.hostname || !body.domain) fail(result);
    return { hostname: body.hostname, domain: body.domain };
  });
  try {
    const { hostname, domain } = await tradingHost;
    return `https://${hostname}.${region}.${domain}`;
  } catch (error) {
    tradingHost = null;
    throw error;
  }
}
