import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The golden set runner: real Bedrock calls, so never part of npm test. Run with npm run eval.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("../..", import.meta.url)) } },
  test: {
    include: ["tools/eval/run.eval.ts", "tools/eval/assistant/live.eval.ts", "tools/eval/tutor-language.eval.ts", "tools/eval/cloud-coach.eval.ts"],
    environment: "node",
    testTimeout: 180_000,
    fileParallelism: false,
  },
});
