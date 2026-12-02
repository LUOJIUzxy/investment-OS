// @vitest-environment node
/**
 * Runs the review fixture to check its answer key: every planted bug really
 * misbehaves, and every decoy really is correct. A passing test here means
 * "the bug is present", so do not fix portfolio.ts to change one.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  sellFifo,
  dropEmptyLots,
  withPosition,
  checkWeights,
  median,
  priceAt,
  PriceCache,
  fetchWithRetry,
  type Lot,
} from "./portfolio";

const lot = (qty: number, price = 10): Lot => ({ qty, price, boughtAt: 0 });

describe("planted bugs in portfolio.ts", () => {
  it("sells-before-checking: a refused sale has already emptied the lots", () => {
    const lots = [lot(5), lot(5)];

    expect(() => sellFifo(lots, 20, 12)).toThrow("not enough shares");

    expect(lots.map((l) => l.qty)).toEqual([0, 0]); // promised: nothing is sold
  });

  it("reassigned-parameter: a fully sold lot stays in the caller's list", () => {
    const lots = [lot(5), lot(5)];

    sellFifo(lots, 5, 12);

    expect(lots.map((l) => l.qty)).toEqual([0, 5]); // promised: [5]
  });

  it("shallow-copy: adding a position changes the portfolio passed in", () => {
    const original = { name: "main", positions: [] };

    withPosition(original, "NVDA", [lot(1)]);

    expect(original.positions).toHaveLength(1); // promised: 0
  });

  it("float-equality: some weights that add up to 1 are rejected, depending on their order", () => {
    expect(() => checkWeights([0.6, 0.3, 0.1])).toThrow("weights must add up to 1");
    expect(() => checkWeights(Array(10).fill(0.1))).toThrow("weights must add up to 1");
    expect(() => checkWeights([0.1, 0.3, 0.6])).not.toThrow(); // the same three, reordered
  });

  it("default-sort: the median of 9, 10 and 100 comes out as 100", () => {
    expect(median([9, 10, 100])).toBe(100); // should be 10
  });

  it("price-after-not-before: returns the next price, or nothing at the end", () => {
    const points = [
      { t: 1, price: 10 },
      { t: 5, price: 20 },
    ];

    expect(priceAt(points, 3)).toBe(20); // should be 10
    expect(priceAt(points, 9)).toBeUndefined(); // should be 20
  });

  it("read-does-not-count-as-use: a price that was just read is the one evicted", () => {
    const cache = new PriceCache(2);
    cache.set("A", 1);
    cache.set("B", 2);
    cache.get("A");

    cache.set("C", 3);

    expect(cache.get("A")).toBeUndefined(); // should still be 1, with B evicted
    expect(cache.get("B")).toBe(2);
  });

  it("sleep-not-awaited: two failures are retried with no wait at all", async () => {
    let calls = 0;
    const started = Date.now();

    const price = await fetchWithRetry(
      async () => {
        if (++calls < 3) throw new Error("down");
        return 42;
      },
      3,
      40,
    );

    expect(price).toBe(42);
    expect(Date.now() - started).toBeLessThan(40); // should be at least 40 + 80
  });
});

describe("decoys in portfolio.ts", () => {
  it("splice-in-a-loop: removes every empty lot, including neighbours", () => {
    const lots = [lot(0), lot(0), lot(3), lot(0)];

    dropEmptyLots(lots);

    expect(lots.map((l) => l.qty)).toEqual([3]);
  });

  it("unsigned-shift: the search looks at the right points (its only fault is the index it returns)", () => {
    const points = [1, 2, 3, 4, 5].map((t) => ({ t, price: t * 10 }));

    // Shifted by one for every t, which is the planted bug and not the midpoint.
    expect([0, 1, 2, 3, 4].map((t) => priceAt(points, t))).toEqual([10, 20, 30, 40, 50]);
  });

  it("evicts-first-key: with no reads in between, the oldest entry is the one dropped", () => {
    const cache = new PriceCache(2);
    cache.set("A", 1);
    cache.set("B", 2);
    cache.set("C", 3);

    expect([cache.get("A"), cache.get("B"), cache.get("C")]).toEqual([undefined, 2, 3]);
  });

  it("retry-loop-bound: `retries` of 2 means three tries in all", async () => {
    let calls = 0;

    await expect(
      fetchWithRetry(
        async () => {
          calls++;
          throw new Error("down");
        },
        2,
        1,
      ),
    ).rejects.toThrow("down");

    expect(calls).toBe(3);
  });
});

describe("the answer keys point at the right lines", () => {
  const fixtures = path.resolve("labs/review-committee/fixtures");
  it.each([
    ["transfer.ts.txt", "transfer.truth.json"],
    ["portfolio.ts", "portfolio.truth.json"],
    ["engine.ts", "engine.truth.json"],
  ])("%s", (codeFile, truthFile) => {
    const lines = readFileSync(path.join(fixtures, codeFile), "utf8").split("\n");
    const key = JSON.parse(readFileSync(path.join(fixtures, truthFile), "utf8")) as {
      bugs: { id: string; lines: number[]; snippet: string }[];
      decoys: { id: string; lines: number[]; snippet: string }[];
    };

    for (const entry of [...key.bugs, ...key.decoys]) {
      expect(lines[entry.lines[0] - 1], entry.id).toContain(entry.snippet);
    }
  });
});
