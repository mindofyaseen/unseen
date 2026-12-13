import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "server/**/*.test.ts", "tests/unit/**/*.test.ts", "tools/**/*.test.ts", "components/**/*.test.ts", "scenes/**/*.test.ts"],
    environment: "node",
  },
});
