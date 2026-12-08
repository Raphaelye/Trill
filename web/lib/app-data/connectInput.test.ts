import { describe, expect, it } from "vitest";
import { parseConnectInput } from "./connectInput";

const GOOD = { label: "  IC  Markets demo ", platform: "mt5", login: "5123 4567", server: " ICMarketsSC-Demo ", password: " p@ss " };

describe("parseConnectInput", () => {
  it("tidies the name, login and server but leaves the password as typed", () => {
    expect(parseConnectInput(GOOD)).toEqual({
      ok: true,
      input: { label: "IC Markets demo", platform: "mt5", login: "51234567", server: "ICMarketsSC-Demo", password: " p@ss " },
    });
  });

  it("names every field that needs fixing", () => {
    const result = parseConnectInput({ label: "", platform: "mt6", login: "abc", server: "", password: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["label", "login", "password", "platform", "server"]);
  });

  it("refuses values that aren't strings", () => {
    const result = parseConnectInput({ ...GOOD, login: 51234567, password: undefined });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toMatchObject({ login: expect.any(String), password: expect.any(String) });
  });

  it("caps the name at 40 characters", () => {
    expect(parseConnectInput({ ...GOOD, label: "x".repeat(41) }).ok).toBe(false);
    expect(parseConnectInput({ ...GOOD, label: "x".repeat(40) }).ok).toBe(true);
  });
});
