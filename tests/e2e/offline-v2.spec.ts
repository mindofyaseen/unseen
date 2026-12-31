import { expect, test } from "@playwright/test";

/**
 * The Unseen 2.0 pages that run in the browser are kept on every device from the first visit, like the
 * older built in pages, so each opens after a fresh load with no connection.
 */
const PAGES: [string, string][] = [
  ["/v2/reader", "Document reader"],
  ["/v2/scratchpad", "Math scratchpad"],
  ["/v2/cloud", "AWS Playground by Ear"],
  ["/v2/cloud/track", "Cloud practice track"],
  ["/v2/tour-maker", "Tour maker"],
  ["/v2/lights-out", "Lights Out"],
  ["/start", "Start here"],
  ["/demo", "Three minute demo"],
  ["/v2/desk", "Homework desk"],
  ["/v2/cloud/studio", "Cloud studio"],
];

test("the 2.0 pages open with no connection after the first visit", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/offline");
  await expect(page.getByRole("main")).toContainText("The offline copies are ready", { timeout: 60_000 });
  await page.context().setOffline(true);
  for (const [path, title] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }), path).toContainText(title);
  }
});
