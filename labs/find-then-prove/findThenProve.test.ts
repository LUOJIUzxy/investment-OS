// @vitest-environment node
import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runRepro } from "./sandbox";
import { findThenProve, type Claim } from "./findThenProve";

const target = path.resolve("labs/find-then-prove/fixtures/target.mjs");

const claims: Claim[] = [
  { id: "avg-ignores-qty", summary: "averagePrice ignores quantity." },
  { id: "drawdown-rising", summary: "maxDrawdown is non-zero for a rising series." },
  { id: "size-zero-stop", summary: "positionSize returns Infinity for a zero stop distance instead of refusing." },
  { id: "avg-empty", summary: "averagePrice mishandles an empty list." },
  { id: "drawdown-slow", summary: "maxDrawdown never returns on long input." },
];

const tests: Record<string, string> = {
  "avg-ignores-qty": `
    import assert from "node:assert/strict";
    import { averagePrice } from "./target.mjs";
    assert.equal(averagePrice([{ price: 10, qty: 1 }, { price: 20, qty: 3 }]), 17.5);`,
  "drawdown-rising": `
    import assert from "node:assert/strict";
    import { maxDrawdown } from "./target.mjs";
    assert.equal(maxDrawdown([1, 2, 3, 4]), 0);`,
  "size-zero-stop": `
    import assert from "node:assert/strict";
    import { positionSize } from "./target.mjs";
    assert.throws(() => positionSize(10000, 0.01, 0));`,
  "avg-empty": `
    import assert from "node:assert/strict";
    assert.equal(avgPrice([]), 0);`,
  "drawdown-slow": `
    while (true) {}`,
};

describe("runRepro", () => {
  it("tells a failed assertion from a passing test", () => {
    expect(runRepro(target, tests["avg-ignores-qty"]).outcome).toBe("assertion_failed");
    expect(runRepro(target, tests["drawdown-rising"]).outcome).toBe("passed");
  });

  it("does not count a test that breaks for another reason", () => {
    const result = runRepro(target, tests["avg-empty"]);

    expect(result.outcome).toBe("errored");
    expect(result.detail).toContain("avgPrice is not defined");
  });

  it("kills a test that does not finish", () => {
    expect(runRepro(target, tests["drawdown-slow"], { timeoutMs: 500 }).outcome).toBe("timed_out");
  });

  it("stops the test from writing outside its sandbox", () => {
    const outside = path.join(tmpdir(), `escape-${process.pid}.txt`);

    const result = runRepro(
      target,
      `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(outside)}, "x");`,
    );

    expect(result.outcome).toBe("errored");
    expect(result.detail).toContain("--allow-fs-write");
    expect(existsSync(outside)).toBe(false);
  });
});

describe("find, then prove", () => {
  it("reports only the claims whose test fails on an assertion, and says why the rest were dropped", async () => {
    const report = await findThenProve({
      targetFile: target,
      scout: () => claims,
      prover: (claim) => tests[claim.id],
      timeoutMs: 500,
    });

    expect(report.reported.map((r) => r.claim.id)).toEqual(["avg-ignores-qty", "size-zero-stop"]);
    expect(report.reported[0].failure).toContain("15");
    expect(report.reported[0].test).toBe(tests["avg-ignores-qty"]);
    expect(report.dropped).toEqual([
      { claim: claims[1], reason: "The test passed, so the claim was not reproduced." },
      {
        claim: claims[3],
        reason: "The test broke before it checked anything: ReferenceError: avgPrice is not defined",
      },
      { claim: claims[4], reason: "The test did not finish within 500 ms." },
    ]);
  }, 20_000);
});
