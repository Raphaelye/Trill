import { describe, expect, it } from "vitest";
import { parseExecuteInput } from "./signalInput";

const VALID = {
  idempotencyKey: "0b8f3c2e-6a1d-4c55-9a7e-3f2d1c0b9a88",
  direction: "short",
  symbol: " xauusd ",
  levels: { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22 },
  orderChoice: "pending",
  accountIds: ["5D0B7C1E-2F3A-4B5C-8D9E-0A1B2C3D4E5F", "5d0b7c1e-2f3a-4b5c-8d9e-0a1b2c3d4e5f"],
  timeframe: "2H",
  read: { symbol: "XAUUSD", entry: 3928.58, stopLoss: 3947.56, takeProfit: 3786.22 },
  rawParse: { symbol: "XAUUSD", entry: "3,928.58" },
};

describe("parseExecuteInput (what Execute sends)", () => {
  it("accepts a confirmation and tidies it", () => {
    expect(parseExecuteInput(VALID)).toEqual({
      idempotencyKey: VALID.idempotencyKey,
      direction: "short",
      symbol: "XAUUSD",
      levels: VALID.levels,
      orderChoice: "pending",
      accountIds: ["5d0b7c1e-2f3a-4b5c-8d9e-0a1b2c3d4e5f"],
      timeframe: "2H",
      read: VALID.read,
      rawParse: VALID.rawParse,
    });
  });

  it("refuses anything malformed", () => {
    const broken: unknown[] = [
      null,
      "execute",
      { ...VALID, idempotencyKey: "abc" },
      { ...VALID, direction: "buy" },
      { ...VALID, symbol: "XAU USD; drop table" },
      { ...VALID, levels: { entry: 3928.58, stopLoss: -1, takeProfit: 3785.22 } },
      { ...VALID, levels: { entry: "3928.58", stopLoss: 3947.56, takeProfit: 3785.22 } },
      { ...VALID, levels: { entry: Number.NaN, stopLoss: 3947.56, takeProfit: 3785.22 } },
      { ...VALID, orderChoice: "limit" },
      { ...VALID, accountIds: [] },
      { ...VALID, accountIds: ["ftmo"] },
      { ...VALID, accountIds: Array.from({ length: 51 }, () => VALID.accountIds[0]) },
      { ...VALID, timeframe: "x".repeat(13) },
      { ...VALID, read: { symbol: "XAUUSD", entry: "3928.58", stopLoss: null, takeProfit: null } },
    ];
    for (const input of broken) expect(parseExecuteInput(input)).toBeNull();
  });

  it("keeps what the reader couldn't read as null, and drops an oversized raw answer", () => {
    const parsed = parseExecuteInput({
      ...VALID,
      timeframe: null,
      read: { symbol: null, entry: 3928.58, stopLoss: null, takeProfit: null },
      rawParse: { notes: "x".repeat(30_000) },
    });
    expect(parsed).toMatchObject({ timeframe: null, read: { symbol: null, stopLoss: null }, rawParse: null });
  });
});
