import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "apps/cli/src/**/*.test.ts",
      "apps/worker/src/**/*.test.ts",
      "apps/site/src/**/*.test.ts",
    ],
    exclude: ["**/node_modules/**"],
    environment: "node",
  },
});
