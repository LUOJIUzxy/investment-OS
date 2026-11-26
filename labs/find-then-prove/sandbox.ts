/**
 * Run one reproduction test against a copy of the target, in a throwaway
 * folder and a separate Node process started with the permission model:
 * it can read its own folder and nothing else, cannot write files and cannot
 * start processes. Network access is NOT blocked by this, and the test can
 * still fake an outcome on purpose (for example by calling process.exit(1)),
 * so this guards against careless tests, not hostile ones.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export type ReproOutcome = "assertion_failed" | "passed" | "errored" | "timed_out";

export interface ReproResult {
  outcome: ReproOutcome;
  /** The assertion message or error, when there is one. */
  detail: string;
}

/** Exit 1 only for a failed assertion; any other throw is exit 2. */
const RUNNER = `
import { AssertionError } from "node:assert";
try {
  await import("./repro.mjs");
  process.exit(0);
} catch (e) {
  console.log(e instanceof AssertionError ? e.message : String(e));
  process.exit(e instanceof AssertionError ? 1 : 2);
}
`;

/** `testSource` is an ES module that imports the code under test from "./target.mjs". */
export function runRepro(
  targetFile: string,
  testSource: string,
  { timeoutMs = 5000 }: { timeoutMs?: number } = {},
): ReproResult {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "repro-")));
  try {
    copyFileSync(targetFile, path.join(dir, "target.mjs"));
    writeFileSync(path.join(dir, "repro.mjs"), testSource);
    writeFileSync(path.join(dir, "run.mjs"), RUNNER);
    const child = spawnSync(
      process.execPath,
      ["--permission", `--allow-fs-read=${dir}`, "run.mjs"],
      { cwd: dir, env: {} as NodeJS.ProcessEnv, encoding: "utf8", timeout: timeoutMs, killSignal: "SIGKILL" },
    );
    const detail = (child.stdout || child.stderr || "").trim();
    if (child.signal || child.error) return { outcome: "timed_out", detail };
    if (child.status === 0) return { outcome: "passed", detail };
    if (child.status === 1) return { outcome: "assertion_failed", detail };
    return { outcome: "errored", detail };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
