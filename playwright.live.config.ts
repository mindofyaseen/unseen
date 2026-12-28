import { defineConfig } from "@playwright/test";

/**
 * Browser tests against a deployed environment with a real backend (sign in, database, realtime).
 * Run: `UNSEEN_LIVE_URL=https://<preview url> npx playwright test -c playwright.live.config.ts`.
 * Never point it at production: each run creates a teacher account and deletes it at the end.
 */
const url = process.env.UNSEEN_LIVE_URL ?? "";
if (/^https:\/\/(www\.)?unseen\.|production/i.test(url)) throw new Error("live tests run against preview only");

export default defineConfig({
  testDir: "tests/live",
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  use: { baseURL: url, channel: process.env.PW_CHANNEL === "chromium" ? "chromium" : "msedge" },
});
