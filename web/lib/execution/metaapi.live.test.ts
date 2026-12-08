import { beforeAll, describe, expect, it } from "vitest";
import { brokerSymbolFor } from "@/lib/domain/symbols";
import { request } from "@/lib/metaapi/api";
import type { BrokerAccount } from "./broker";
import { metaApiBroker } from "./metaapi";

/**
 * The MetaApi broker against a real, already deployed account, with the token in web/.env.local.
 * Read-only: account figures, the symbol list, gold's spec and price, margin and an order lookup.
 * Nothing is deployed, stopped or traded, so it costs nothing beyond the hours the account is
 * already up. Run on request:
 *   METAAPI_LIVE=1 npx vitest run metaapi.live
 * It uses the first deployed, connected account on the token, or METAAPI_TEST_ACCOUNT if set, and
 * skips when there isn't one (start one from the account page or by beginning a signal).
 */
const LIVE = process.env.METAAPI_LIVE === "1";
if (LIVE) process.loadEnvFile(".env.local");

const PROVISIONING = "https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai";

interface Listed {
  _id: string;
  name?: string;
  state?: string;
  connectionStatus?: string;
  region?: string;
}

async function deployedAccount(): Promise<BrokerAccount | null> {
  const result = await request(`${PROVISIONING}/users/current/accounts?limit=100`);
  if (result.status !== 200) throw new Error(`MetaApi answered ${result.status} listing accounts`);
  const list = (Array.isArray(result.body) ? result.body : []) as Listed[];
  const wanted = process.env.METAAPI_TEST_ACCOUNT;
  const found = list.find((a) =>
    wanted ? a._id === wanted : a.state === "DEPLOYED" && a.connectionStatus === "CONNECTED",
  );
  if (!found) return null;
  return {
    id: "metaapi-live-test",
    metaapiAccountId: found._id,
    region: found.region ?? null,
    status: "online",
    balance: null,
    freeMargin: null,
    currency: null,
  };
}

describe.runIf(LIVE)("MetaApi broker, live (read-only)", { timeout: 60_000 }, () => {
  const broker = metaApiBroker();
  let account: BrokerAccount | null = null;
  let brokerSymbols: string[] = [];

  beforeAll(async () => {
    account = await deployedAccount();
    if (account) brokerSymbols = await broker.symbols!(account);
  }, 60_000);

  it("reads the account's live figures", async ({ skip }) => {
    if (!account) return skip("no deployed, connected MetaApi account");
    const state = await broker.accountState(account);
    console.info("account", state);
    expect(state.connected).toBe(true);
    expect(state.currency).toMatch(/^[A-Z]{3}$/);
    expect(state.balance).toBeGreaterThan(0);
    expect(state.openTrades).toBeGreaterThanOrEqual(0);
    expect(state.dailyLossPct).toBeGreaterThanOrEqual(0);
  });

  it("lists the broker's symbols and finds gold under its own name", ({ skip }) => {
    if (!account) return skip("no deployed, connected MetaApi account");
    expect(brokerSymbols.length).toBeGreaterThan(0);
    const gold = brokerSymbolFor("XAUUSD", {}, brokerSymbols);
    console.info("symbols", brokerSymbols.length, "gold as", gold);
    expect(gold).not.toBeNull();
  });

  it("reads gold's spec, price and session, with a default drift", async ({ skip }) => {
    if (!account) return skip("no deployed, connected MetaApi account");
    const gold = brokerSymbolFor("XAUUSD", {}, brokerSymbols)!;
    const market = await broker.market(account, "XAUUSD", gold);
    console.info("market", market);
    expect(market).not.toBeNull();
    expect(market!.spec.symbol).toBe("XAUUSD");
    expect(market!.spec.digits).toBeGreaterThan(0);
    expect(market!.spec.tickValue).toBeGreaterThan(0);
    expect(market!.spec.volumeMin).toBeGreaterThan(0);
    expect(market!.quote.ask).toBeGreaterThanOrEqual(market!.quote.bid);
    expect(market!.driftPoints).toBeGreaterThan(0);
    expect(typeof market!.tradable).toBe("boolean");
  });

  it("answers null for a symbol the broker doesn't have", async ({ skip }) => {
    if (!account) return skip("no deployed, connected MetaApi account");
    await expect(broker.market(account, "NOPE", "NOPE_TRILL_TEST")).resolves.toBeNull();
  });

  it("works out margin for the smallest gold order, or gives up without throwing", async ({ skip }) => {
    if (!account) return skip("no deployed, connected MetaApi account");
    const gold = brokerSymbolFor("XAUUSD", {}, brokerSymbols)!;
    const margin = await broker.requiredMargin!(account, {
      symbol: "XAUUSD",
      brokerSymbol: gold,
      direction: "long",
      type: "market",
      volume: 0.01,
      openPrice: null,
      stopLoss: 0,
      takeProfit: 0,
      clientId: "TR_livetest00_margin0000",
    });
    console.info("margin for 0.01 lot", margin);
    if (margin != null) expect(margin).toBeGreaterThan(0);
  });

  it("finds no order for a clientId Trill never sent", async ({ skip }) => {
    if (!account) return skip("no deployed, connected MetaApi account");
    await expect(broker.findOrder(account, "TR_0000000000_0000000000")).resolves.toBeNull();
  });
});
