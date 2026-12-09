import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "server/**/*.test.ts", "tests/unit/**/*.test.ts", "tools/**/*.test.ts"],
    environment: "node",
  },
});
