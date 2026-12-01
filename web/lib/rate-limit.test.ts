import { describe, expect, it } from "vitest";
import { takeToken } from "./rate-limit";

describe("takeToken", () => {
  it("allows up to the limit inside the window, then refuses", () => {
    const key = `test-${Math.random()}`;
    expect([0, 1, 2].map((t) => takeToken(key, 3, 1_000, t))).toEqual([true, true, true]);
    expect(takeToken(key, 3, 1_000, 500)).toBe(false);
  });

  it("allows again once the oldest request leaves the window", () => {
    const key = `test-${Math.random()}`;
    takeToken(key, 2, 1_000, 0);
    takeToken(key, 2, 1_000, 100);
    expect(takeToken(key, 2, 1_000, 999)).toBe(false);
    expect(takeToken(key, 2, 1_000, 1_000)).toBe(true);
  });

  it("counts each key on its own", () => {
    const a = `a-${Math.random()}`;
    const b = `b-${Math.random()}`;
    takeToken(a, 1, 1_000, 0);
    expect(takeToken(a, 1, 1_000, 1)).toBe(false);
    expect(takeToken(b, 1, 1_000, 1)).toBe(true);
  });
});
