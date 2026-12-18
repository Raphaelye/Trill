import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MetaApiError,
  TRILL_MAGIC,
  createAccount,
  findAccounts,
  listAccountStates,
  readAccount,
  redeployAccount,
  removeAccount,
  retryAfterSeconds,
  updatePassword,
} from "./api";

/**
 * The MetaApi client against a stubbed fetch: what it sends and how it reads each answer.
 * Nothing here reaches MetaApi. lib/metaapi/api.live.test.ts makes free, read-only calls.
 */

type Call = { url: string; init: RequestInit };
let calls: Call[];

function answer(status: number, body?: unknown, headers: Record<string, string> = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
    }),
  );
}

beforeEach(() => {
  calls = [];
  vi.stubEnv("METAAPI_TOKEN", "test-token");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const ACCOUNT = { name: "Demo · 1a2b3c4d", login: "51234567", password: "secret", server: "ICMarketsSC-Demo", platform: "mt5" as const };
const TX = "0123456789abcdef0123456789abcdef";

describe("createAccount", () => {
  it("sends the account on cloud-g2 with the transaction ID and token", async () => {
    answer(201, { id: "mapi-1", state: "DEPLOYED" });
    await expect(createAccount(ACCOUNT, TX)).resolves.toEqual({ kind: "created", id: "mapi-1" });

    const { url, init } = calls[0];
    expect(url).toBe("https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai/users/current/accounts");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ "auth-token": "test-token", "transaction-id": TX, "content-type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      name: ACCOUNT.name,
      login: "51234567",
      password: "secret",
      server: "ICMarketsSC-Demo",
      platform: "mt5",
      magic: TRILL_MAGIC,
      type: "cloud-g2",
      reliability: "high",
      metastatsApiEnabled: false,
      riskManagementApiEnabled: false,
    });
  });

  it("asks to come back later on 202, using Retry-After", async () => {
    answer(202, { error: "AcceptedError" }, { "retry-after": "12" });
    await expect(createAccount(ACCOUNT, TX)).resolves.toEqual({ kind: "pending", retryAfterSec: 12, stage: "login" });
  });

  it("says when MetaApi is still reading the broker server's settings", async () => {
    answer(202, { error: "AcceptedError", message: "Automatic broker settings detection is in progress, please retry in 60 seconds" }, { "retry-after": "60" });
    await expect(createAccount(ACCOUNT, TX)).resolves.toEqual({ kind: "pending", retryAfterSec: 60, stage: "settings" });
  });

  it("throws MetaApi's refusal with its details", async () => {
    answer(400, { error: "ValidationError", message: "We failed to authenticate", details: "E_AUTH" });
    const error = await createAccount(ACCOUNT, TX).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MetaApiError);
    expect(error).toMatchObject({ status: 400, body: { details: "E_AUTH" } });
  });

  it("never puts the password in the error", async () => {
    answer(500, { error: "InternalError", message: "oops" });
    const error = (await createAccount(ACCOUNT, TX).catch((e: unknown) => e)) as Error;
    expect(error.message).not.toContain("secret");
  });

  it("refuses to run without a token", async () => {
    vi.stubEnv("METAAPI_TOKEN", "");
    answer(201, { id: "x" });
    await expect(createAccount(ACCOUNT, TX)).rejects.toThrow(/METAAPI_TOKEN/);
    expect(calls).toHaveLength(0);
  });
});

describe("account reads and commands", () => {
  it("reads state, connection and region, and null for an account MetaApi doesn't have", async () => {
    answer(200, { _id: "mapi-1", state: "DEPLOYED", connectionStatus: "CONNECTED", region: "london" });
    await expect(readAccount("mapi-1")).resolves.toEqual({ state: "DEPLOYED", connectionStatus: "CONNECTED", region: "london" });
    answer(404, { error: "NotFoundError" });
    await expect(readAccount("gone")).resolves.toBeNull();
  });

  it("treats removing an account that is already gone as done", async () => {
    answer(404, { error: "NotFoundError" });
    await expect(removeAccount("gone")).resolves.toBeUndefined();
    expect(calls[0].init.method).toBe("DELETE");
  });

  it("finds accounts by exact login and server only", async () => {
    answer(200, [
      { _id: "a", login: "51234567", server: "ICMarketsSC-Demo" },
      { _id: "b", login: "51234567", server: "ICMarketsSC-Demo02" },
      { _id: "c", login: "512345670", server: "ICMarketsSC-Demo" },
    ]);
    await expect(findAccounts("51234567", "ICMarketsSC-Demo")).resolves.toEqual(["a"]);
    expect(calls[0].url).toContain("query=51234567");
  });
});

describe("listAccountStates", () => {
  it("maps every account's state by its MetaApi ID", async () => {
    answer(200, [{ _id: "a", state: "DEPLOYED", connectionStatus: "CONNECTED", region: "london" }, { _id: "b", state: "UNDEPLOYED" }]);
    const states = await listAccountStates();
    expect(states.get("a")).toEqual({ state: "DEPLOYED", connectionStatus: "CONNECTED", region: "london" });
    expect(states.get("b")).toEqual({ state: "UNDEPLOYED", connectionStatus: "DISCONNECTED", region: null });
    expect(calls).toHaveLength(1);
  });

  it("throws rather than report no accounts when MetaApi refuses", async () => {
    answer(403, { error: "ForbiddenError" });
    await expect(listAccountStates()).rejects.toThrow("MetaApi 403");
  });
});

describe("retryAfterSeconds", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  it("reads seconds, an HTTP date, or the body's recommended time", () => {
    expect(retryAfterSeconds("60", null, now)).toBe(60);
    expect(retryAfterSeconds("Thu, 03 Dec 2026 12:00:30 GMT", null, now)).toBe(30);
    expect(retryAfterSeconds(null, { metadata: { recommendedRetryTime: "2026-12-03T12:00:05Z" } }, now)).toBe(5);
    expect(retryAfterSeconds(null, null, now)).toBeNull();
  });
});

describe("updatePassword", () => {
  const { name, server, password } = ACCOUNT;

  it("sends the password with the fields MetaApi requires, and the magic number so it can't be lost", async () => {
    answer(204);
    await expect(updatePassword("mapi/1", { name, server, password })).resolves.toBeUndefined();
    const { url, init } = calls[0];
    expect(url).toMatch(/\/users\/current\/accounts\/mapi%2F1$/);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ name, server, password, magic: TRILL_MAGIC });
  });

  it("fails on a refusal, and on an answer that doesn't say it was saved", async () => {
    answer(400, { error: "ValidationError", details: "E_AUTH" });
    await expect(updatePassword("mapi-1", { name, server, password })).rejects.toMatchObject({ status: 400, body: { details: "E_AUTH" } });
    answer(202, { error: "AcceptedError" });
    await expect(updatePassword("mapi-1", { name, server, password })).rejects.toBeInstanceOf(MetaApiError);
  });

  it("restarts with one request", async () => {
    answer(204);
    await redeployAccount("mapi-1");
    expect(calls.map((c) => [c.init.method, c.url.split("/accounts/")[1]])).toEqual([["POST", "mapi-1/redeploy"]]);
  });
});
