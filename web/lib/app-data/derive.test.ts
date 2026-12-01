import { describe, expect, it } from "vitest";
import { outcomeNote, outcomeSummary, outcomeTitle, skipGroups, totalRisk } from "./derive";
import { buildSampleData, sampleOutcome } from "./sample";

const data = buildSampleData(new Date("2026-11-30T14:00:00Z"), "returning");
const signal = (id: string) => data.signals.find((s) => s.signal.id === id)!;

describe("a signal's outcome (design canvas, Results)", () => {
  it("2 placed, 1 skipped (XAUUSD Short)", () => {
    const { executions } = signal("s-1047");
    expect(outcomeTitle(executions)).toBe("Orders placed");
    expect(outcomeSummary(executions)).toBe("2 placed · 1 skipped");
    expect(outcomeNote(executions)).toBe("Pending orders fill at your broker if price reaches Entry.");
    // The skipped account adds no risk.
    expect(totalRisk(executions)).toBeCloseTo(740.22, 2);
  });

  it("everything filled", () => {
    expect(outcomeTitle(signal("s-1046").executions)).toBe("Orders filled");
    expect(outcomeNote(signal("s-1046").executions)).toBeNull();
  });

  it("one order filled and one skipped reads as one order", () => {
    expect(outcomeTitle(signal("s-1044").executions)).toBe("Order filled");
  });

  it("a failed order leads the title and names the account Retry sends to", () => {
    const { executions } = signal("s-1045");
    expect(outcomeTitle(executions)).toBe("1 order failed");
    expect(outcomeNote(executions)).toBe("Retry sends the order to Exness Live only.");
  });

  it("an unconfirmed order asks for a check", () => {
    expect(outcomeTitle(signal("s-1042").executions)).toBe("1 order to check");
  });
});

describe("sample outcomes", () => {
  it("live: orders still on their way", () => {
    const { executions, signal: s } = sampleOutcome(signal("s-1047"), "live");
    expect(s.status).toBe("executing");
    expect(outcomeTitle(executions)).toBe("Placing orders");
    expect(outcomeSummary(executions)).toBe("1 placed · 1 placing · 1 skipped");
    expect(outcomeNote(executions)).toBe("You can leave this page. Orders keep going and show up in History.");
  });

  it("failed: the last order sent fails, the first keeps its order", () => {
    const { executions } = sampleOutcome(signal("s-1047"), "failed");
    expect(executions.map((e) => e.status)).toEqual(["placed", "failed", "skipped"]);
    expect(outcomeTitle(executions)).toBe("1 order failed");
  });

  it("none: every account skipped, reasons grouped once (PRD §8)", () => {
    const { executions } = sampleOutcome(signal("s-1047"), "none");
    expect(outcomeTitle(executions)).toBe("No orders were placed");
    expect(totalRisk(executions)).toBe(0);
    expect(skipGroups(executions)).toEqual([
      {
        message: "Market is closed for this symbol.",
        action: "Retry when it opens, or use a pending order.",
        accounts: ["FTMO Challenge", "Exness Live", "IC Markets Raw"],
      },
    ]);
  });
});
