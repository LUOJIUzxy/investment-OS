import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globalSetup: ["./vitest.global-setup.ts"],
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
    fileParallelism: false,
    // DATABASE_URL: tests wipe tables, so they get their own file (see
    // vitest.global-setup.ts) instead of the app's prisma/dev.db.
    // LANGSMITH_TRACING: a developer's .env must not make the suite send
    // traces of test data; the tracing tests switch it on against a local fake.
    env: {
      EMBEDDING_PROVIDER: "none",
      DATABASE_URL: "file:./test.db",
      LANGSMITH_TRACING: "false",
    },
  },
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
});
