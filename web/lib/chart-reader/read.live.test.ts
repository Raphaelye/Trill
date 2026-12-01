import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readChart } from "./read";

/**
 * The chart reader against the real OpenAI API, on the sample charts in /assets. Costs a cent or
 * so, so it only runs on request:  OPENAI_LIVE=1 npx vitest run chart-reader
 * Set OPENAI_CHART_MODEL to try another model before changing the default.
 */
const LIVE = process.env.OPENAI_LIVE === "1";
if (LIVE) process.loadEnvFile(".env.local");

const SYMBOLS = ["EURUSD", "GBPJPY", "NAS100", "USDJPY", "XAUUSD"];
const PRINTED = { symbol: "XAUUSD", entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22, timeframe: "2H" };

describe.runIf(LIVE)("chart reader, live", { timeout: 60_000 }, () => {
  it("reads the XAUUSD Short exactly", async () => {
    const out = await readChart({
      image: readFileSync("../assets/Short chart.jpg"),
      mimeType: "image/jpeg",
      direction: "short",
      symbols: SYMBOLS,
    });
    expect(out.parse).toMatchObject({ status: "read", result: PRINTED });
  });

  it("copies printed digits even when they don't fit the tab (the mirrored chart)", async () => {
    // The Long asset is the Short chart flipped with its labels unchanged: the reader must not
    // "fix" them. The confirmation screen then says they look like a Short.
    const out = await readChart({
      image: readFileSync("../assets/Long chart.jpg"),
      mimeType: "image/jpeg",
      direction: "long",
      symbols: SYMBOLS,
    });
    expect(out.parse).toMatchObject({ status: "read", result: PRINTED });
  });

  it("finds no position box in an image that isn't a chart", async () => {
    const out = await readChart({
      image: readFileSync("../assets/logo.png"),
      mimeType: "image/png",
      direction: "short",
      symbols: SYMBOLS,
    });
    expect(out.parse).toEqual({ status: "no_box" });
  });
});
