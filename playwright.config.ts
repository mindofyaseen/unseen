import { defineConfig } from "@playwright/test";

/**
 * Browser tests for the flagship site (ADR-042). Not part of `npm run check`: run
 * `npm run build` first, then `npm run e2e`. Uses the installed Microsoft Edge.
 */
export default defineConfig({
  // The 3D runs on software WebGL (SwiftShader), which is CPU bound: more workers starve each other.
  workers: process.env.PERF ? 1 : 2,
  testDir: "tests/e2e",
  // Two browsers that draw 3D in software keep every core busy, so a page may take a while to answer. The
  // longest journey needs 39 seconds alone.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://localhost:3911",
    // Edge locally; CI sets PW_CHANNEL=chromium: full Chromium in new headless mode, which has
    // SwiftShader WebGL (the default headless shell has none, so the 3D would fall back).
    channel: process.env.PW_CHANNEL === "chromium" ? "chromium" : "msedge",
    // Speed is measured on the real graphics card (`PERF=1`, tests/e2e/perf.spec.ts).
    launchOptions: { args: process.env.PERF ? [] : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] },
  },
  webServer: { command: "npx next start -p 3911", url: "http://localhost:3911", reuseExistingServer: true, timeout: 60_000 },
});
