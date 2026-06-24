import { describe, it, expect } from "vitest";
import { ActionInput, MARKETS, RECOMMENDATIONS } from "@/lib/types";
describe("types", () => {
  it("validates a minimal action", () => {
    const r = ActionInput.safeParse({
      assetName: "BTC",
      market: "WEB3",
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      time: "2026-06-24T00:00:00.000Z",
    });
    expect(r.success).toBe(true);
  });
  it("rejects bad market", () => {
    const r = ActionInput.safeParse({
      assetName: "X",
      market: "FX",
      actionType: "BUY",
      strategyType: "OTHER",
      time: "2026-06-24T00:00:00.000Z",
    });
    expect(r.success).toBe(false);
  });
  it("exposes enum arrays", () => {
    expect(MARKETS).toContain("A_SHARES");
    expect(RECOMMENDATIONS).toContain("WAIT");
  });
});
