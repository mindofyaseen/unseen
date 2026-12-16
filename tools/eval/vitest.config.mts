import { defineConfig } from "vitest/config";

// The golden set runner: real Bedrock calls, so never part of npm test. Run with npm run eval.
export default defineConfig({
  test: {
    include: ["tools/eval/run.eval.ts", "tools/eval/assistant/live.eval.ts", "tools/eval/tutor-language.eval.ts"],
    environment: "node",
    testTimeout: 180_000,
    fileParallelism: false,
  },
});
