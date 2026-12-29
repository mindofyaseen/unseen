import { expect, test } from "@playwright/test";
import { axeProblems, pageErrors, tooWide } from "./helpers";

/** The Document Reader (/v2/reader) with the built in sample: no file and no network call. */
test.describe("Document reader", () => {
  test.beforeEach(async ({ page }) => {
    // The sample needs no server; any page call would be a bug, so it is refused loudly.
    await page.route("**/api/ai/page", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "daily_ai_budget_reached" }) }));
  });

  test("passes axe and fits a phone", async ({ page }) => {
    const errors = pageErrors(page);
    await page.goto("/v2/reader");
    await expect(page.getByRole("heading", { level: 1, name: "Document reader" })).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
    await page.getByRole("button", { name: "Open the sample document" }).click();
    expect(await axeProblems(page)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await tooWide(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("reads the sample, pauses and resumes at the same sentence, and keeps the place", async ({ page }) => {
    await page.goto("/v2/reader");
    await page.getByRole("button", { name: "Open the sample document" }).click();
    const said = page.locator("#reader-live [aria-live=polite]");
    const status = page.locator("#reader-status");
    await expect(said).toContainText("Press Space to read");
    await expect(page.getByRole("heading", { level: 2, name: "Sample: quadratic functions" })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(said).toHaveText("Sample: quadratic functions");
    await expect(page.locator("#reader-text mark")).toHaveText("Sample: quadratic functions");

    await page.keyboard.press("Space");
    await expect(status).toContainText("Paused at: ");
    const at = (await status.textContent())!.replace("Paused at: ", "").trim();
    await page.keyboard.press("Space");
    await expect(said).toContainText(at);

    // The place is kept on this device: opening the sample again says where reading goes on.
    await page.keyboard.press("Escape");
    await expect(status).toContainText("Paused at: ");
    const kept = (await status.textContent())!.replace("Paused at: ", "").trim();
    await page.reload();
    await page.getByRole("button", { name: "Open the sample document" }).click();
    await expect(status).toHaveText(`Resuming at: ${kept}`);
  });

  test("D reaches the diagram, the Conductor speaks and Back to reading returns", async ({ page }) => {
    await page.goto("/v2/reader");
    await page.getByRole("button", { name: "Open the sample document" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Sample: quadratic functions" })).toBeFocused();
    await page.keyboard.press("Space");
    await page.keyboard.press("d");
    await expect(page.getByRole("heading", { level: 2, name: /^Diagram: / })).toBeFocused();
    await expect(page.getByRole("button", { name: "Next step" })).toBeVisible();
    const said = page.locator("#reader-live [aria-live=polite]");
    await expect(said).not.toBeEmpty();
    await page.getByRole("button", { name: "Next step" }).click();
    await page.getByRole("button", { name: "Back to reading" }).click();
    await expect(page.getByRole("heading", { level: 2, name: /^Diagram: / })).toHaveCount(0);
    await expect(said).toContainText("Back to reading. Handwritten note");
    await expect(page.locator("#reader-status")).toContainText("Reading: ");
  });
});
