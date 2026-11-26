/**
 * Find, then prove: a scout's bug claim is not reported until a second agent
 * has written a test for it and that test has failed, on an assertion, against
 * the real code in a sandbox. A claim nobody could reproduce is dropped with
 * the reason, so the reader of the report never sees it as a finding.
 */
import { runRepro } from "./sandbox";

export interface Claim {
  id: string;
  summary: string;
}

export interface Proven {
  claim: Claim;
  /** The test that failed. Read it: a failing test shows the test fails, not that the claim is worded right. */
  test: string;
  /** The assertion message. */
  failure: string;
}

export interface Report {
  reported: Proven[];
  dropped: { claim: Claim; reason: string }[];
}

export interface Options {
  targetFile: string;
  /** The seam for the scout model: read the code, return suspected bugs. */
  scout(): Claim[] | Promise<Claim[]>;
  /** The seam for the prover model: one claim in, the source of one test out. */
  prover(claim: Claim): string | Promise<string>;
  timeoutMs?: number;
}

export async function findThenProve({ targetFile, scout, prover, timeoutMs = 5000 }: Options): Promise<Report> {
  const report: Report = { reported: [], dropped: [] };
  for (const claim of await scout()) {
    const test = await prover(claim);
    const result = runRepro(targetFile, test, { timeoutMs });
    if (result.outcome === "assertion_failed") {
      report.reported.push({ claim, test, failure: result.detail });
      continue;
    }
    const reason =
      result.outcome === "passed"
        ? "The test passed, so the claim was not reproduced."
        : result.outcome === "timed_out"
          ? `The test did not finish within ${timeoutMs} ms.`
          : `The test broke before it checked anything: ${result.detail.split("\n")[0]}`;
    report.dropped.push({ claim, reason });
  }
  return report;
}
