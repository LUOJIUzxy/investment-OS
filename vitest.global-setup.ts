import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";

/**
 * The suite's beforeEach hooks delete every row in most tables, so tests must
 * never share a database with the running app. Each run starts from a fresh
 * prisma/test.db built from the current schema; prisma/dev.db is not touched.
 * (vitest.config.ts points DATABASE_URL at the same file for the test workers.)
 */
export const TEST_DATABASE_URL = "file:./test.db";

export default function setup() {
  for (const file of ["prisma/test.db", "prisma/test.db-journal"]) {
    rmSync(file, { force: true });
  }
  execFileSync("npx", ["prisma", "db", "push", "--skip-generate"], {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "pipe",
  });
}
