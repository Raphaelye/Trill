import { describe, expect, it } from "vitest";
import { brokerSymbolFor, canonicalSymbol } from "./symbols";

/** A slice of the Exness MT5 trial server's 358 symbols, as MetaApi lists them. */
const EXNESS = ["XAUUSDm", "XAUUSD247m", "XAUEURm", "EURUSDm", "US30m", "US30_x10m", "BTCUSDm", "BTCUSDTm"];

describe("canonicalSymbol", () => {
  it("drops a broker's suffix", () => {
    expect(canonicalSymbol("XAUUSDm")).toBe("XAUUSD");
    expect(canonicalSymbol("US100.cash")).toBe("US100");
    expect(canonicalSymbol("EURUSD.r")).toBe("EURUSD");
    expect(canonicalSymbol("US30_x10m")).toBe("US30");
    expect(canonicalSymbol("EURUSD+")).toBe("EURUSD");
  });

  it("keeps names that are a different instrument, or have no suffix", () => {
    expect(canonicalSymbol("XAUUSD247m")).toBe("XAUUSD247");
    expect(canonicalSymbol("BTCUSDTm")).toBe("BTCUSDT");
    expect(canonicalSymbol("EURUSD")).toBe("EURUSD");
    expect(canonicalSymbol("#AAPL")).toBe("#AAPL");
  });
});

describe("brokerSymbolFor", () => {
  it("follows the account's symbol map first", () => {
    expect(brokerSymbolFor("NAS100", { NAS100: "US100.cash" }, [...EXNESS, "US100.cash"])).toBe("US100.cash");
    expect(brokerSymbolFor("XAUUSD", { XAUUSD: "XAUUSD247m" }, EXNESS)).toBe("XAUUSD247m");
  });

  it("checks a mapped name against the broker's list, and spells it the broker's way", () => {
    expect(brokerSymbolFor("XAUUSD", { XAUUSD: "xauusdm" }, EXNESS)).toBe("XAUUSDm");
    expect(brokerSymbolFor("NAS100", { NAS100: "US100.cash" }, EXNESS)).toBeNull();
    // No list read yet: the trader's word is all there is.
    expect(brokerSymbolFor("NAS100", { NAS100: "US100.cash" }, [])).toBe("US100.cash");
  });

  it("finds the broker's suffixed name when nothing is mapped", () => {
    expect(brokerSymbolFor("XAUUSD", {}, EXNESS)).toBe("XAUUSDm");
    expect(brokerSymbolFor("EURUSD", {}, EXNESS)).toBe("EURUSDm");
    expect(brokerSymbolFor("BTCUSD", {}, EXNESS)).toBe("BTCUSDm");
  });

  it("prefers the exact name, then the shortest suffix", () => {
    expect(brokerSymbolFor("XAUUSD", {}, ["XAUUSD.r", "XAUUSD"])).toBe("XAUUSD");
    expect(brokerSymbolFor("US30", {}, EXNESS)).toBe("US30m");
  });

  it("never matches a different instrument or an unknown symbol", () => {
    expect(brokerSymbolFor("BTCUSDT", {}, ["BTCUSDm"])).toBeNull();
    expect(brokerSymbolFor("GBPJPY", {}, EXNESS)).toBeNull();
    expect(brokerSymbolFor("XAUUSD", {}, [])).toBeNull();
    expect(brokerSymbolFor("", {}, EXNESS)).toBeNull();
  });
});
