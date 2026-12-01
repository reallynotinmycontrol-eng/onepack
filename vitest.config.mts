import path from "node:path";
import { defineConfig } from "vitest/config";

const resolve = {
  alias: {
    "@": path.resolve(import.meta.dirname, "src"),
    // `server-only` throws outside the React server runtime; stub it for tests.
    "server-only": path.resolve(import.meta.dirname, "src/test/server-only-stub.ts"),
  },
};

export default defineConfig({
  test: {
    coverage: { provider: "v8", include: ["src/lib/**", "scripts/**"] },
    projects: [
      {
        resolve,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
          exclude: ["**/*.int.test.ts", "e2e/**", "node_modules/**"],
        },
      },
      {
        resolve,
        test: {
          // Database tests share TEST_DATABASE_URL and wipe tables, so run them one file at a time.
          name: "integration",
          environment: "node",
          include: ["src/**/*.int.test.ts", "scripts/**/*.int.test.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
});
