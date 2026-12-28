import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The same "@/" as tsconfig.json, so a tested module imports like any other.
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["packages/*/src/**/*.test.ts", "server/**/*.test.ts", "tests/unit/**/*.test.ts", "tools/**/*.test.ts", "components/**/*.test.ts", "scenes/**/*.test.ts", "app/**/*.test.ts", "core/**/*.test.ts", "features/**/*.test.ts"],
    environment: "node",
  },
});
