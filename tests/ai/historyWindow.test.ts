import { describe, it, expect } from "vitest";
import { pruneInBatches, type WindowTurn } from "@/lib/ai/historyWindow";

/** m0 (user), m1 (assistant), m2 (user), ... — content names its own index. */
function alternating(n: number): WindowTurn[] {
  return Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
    content: `m${i}`,
  }));
}

const opts = { maxMessages: 40, batchSize: 20 };

describe("pruneInBatches", () => {
  it("keeps the whole history while it fits", () => {
    const kept = pruneInBatches(alternating(40), opts);
    expect(kept).toHaveLength(40);
    expect(kept[0].content).toBe("m0");
  });

  it("drops a whole batch, not one message, once the history overflows", () => {
    const kept = pruneInBatches(alternating(41), opts);
    expect(kept[0].content).toBe("m20");
    expect(kept).toHaveLength(21);
    expect(kept[kept.length - 1].content).toBe("m40");
  });

  it("keeps the same first message as the history grows inside a batch", () => {
    // The cache-stability property: a sliding window would start at m1, m2, …
    // and change the prompt prefix on every turn.
    for (const n of [41, 45, 52, 60]) {
      expect(pruneInBatches(alternating(n), opts)[0].content).toBe("m20");
    }
  });

  it("drops the next batch only when the window overflows again", () => {
    expect(pruneInBatches(alternating(61), opts)[0].content).toBe("m40");
  });

  it("never starts the window on an assistant turn", () => {
    // A failed reply leaves two user turns in a row, flipping the parity so
    // the batch boundary (index 20) lands on an assistant turn.
    const history: WindowTurn[] = [
      { role: "user", content: "retry" },
      ...alternating(41).map((t, i) => ({ ...t, content: `m${i + 1}` })),
    ];
    expect(history[20].role).toBe("assistant");
    const kept = pruneInBatches(history, opts);
    expect(kept[0]).toEqual({ role: "user", content: "m21" });
  });
});
