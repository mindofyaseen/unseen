import { defineConfig } from "vitest/config";

// The live simulator: real Bedrock calls and a real browser, so never part of npm test. Run with npm run sim.
export default defineConfig({
  resolve: { alias: { "@": new URL("../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1") } },
  test: { include: ["tools/persona-sim/run.sim.ts"], environment: "node", testTimeout: 900_000, fileParallelism: false },
});
