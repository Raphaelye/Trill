import { describe, expect, it } from "vitest";
import { findAccounts, readAccount } from "./api";

/**
 * The MetaApi client against the real API with the token in web/.env.local. Read-only calls,
 * which MetaApi doesn't charge for; nothing is added, started or removed. Run on request:
 *   METAAPI_LIVE=1 npx vitest run metaapi
 */
const LIVE = process.env.METAAPI_LIVE === "1";
if (LIVE) process.loadEnvFile(".env.local");

describe.runIf(LIVE)("MetaApi, live (read-only)", { timeout: 30_000 }, () => {
  it("accepts the token and searches accounts", async () => {
    await expect(findAccounts("1", "no-such-server")).resolves.toEqual([]);
  });

  it("answers null for an account it doesn't have", async () => {
    await expect(readAccount("0123456789abcdef0123456789abcdef")).resolves.toBeNull();
  });
});
