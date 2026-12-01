import { describe, expect, it } from "vitest";
import { checkLevels, decimalsOf, fitsDirection } from "./levels";

const SHORT_LEVELS = { entry: 3928.58, stopLoss: 3947.56, takeProfit: 3785.22 };
const LONG_LEVELS = { entry: 3928.58, stopLoss: 3909.6, takeProfit: 4071.94 };

describe("fitsDirection (PRD §6.6)", () => {
  it("Long needs SL < Entry < TP", () => {
    expect(fitsDirection("long", LONG_LEVELS)).toBe(true);
    expect(fitsDirection("long", SHORT_LEVELS)).toBe(false);
  });

  it("Short needs TP < Entry < SL", () => {
    expect(fitsDirection("short", SHORT_LEVELS)).toBe(true);
    expect(fitsDirection("short", LONG_LEVELS)).toBe(false);
  });

  it("rejects a level equal to Entry", () => {
    expect(fitsDirection("short", { ...SHORT_LEVELS, stopLoss: SHORT_LEVELS.entry })).toBe(false);
  });
});

describe("checkLevels", () => {
  it("is ok when the levels fit the tab", () => {
    expect(checkLevels("short", SHORT_LEVELS)).toEqual({ kind: "ok" });
  });

  it("offers the other tab when the numbers fit it (wrong-tab detection)", () => {
    expect(checkLevels("long", SHORT_LEVELS)).toEqual({ kind: "other_direction", other: "short" });
    expect(checkLevels("short", LONG_LEVELS)).toEqual({ kind: "other_direction", other: "long" });
  });

  it("is out of order when they fit neither direction", () => {
    // Entry above both SL and TP.
    expect(checkLevels("short", { entry: 4000, stopLoss: 3950, takeProfit: 3900 })).toEqual({ kind: "out_of_order" });
  });
});

describe("decimalsOf", () => {
  it("counts the decimals typed", () => {
    expect(decimalsOf("3928.58")).toBe(2);
    expect(decimalsOf("3928")).toBe(0);
    expect(decimalsOf("1.08420")).toBe(5);
    expect(decimalsOf("3928.580")).toBe(3);
  });
});
