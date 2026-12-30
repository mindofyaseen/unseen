import { expect, test } from "@playwright/test";
import { axeProblems, pageErrors, tooWide } from "./helpers";

/** The homework desk: the sample heard, the working written beside it and sent back as text, keyboard only. */
test.describe("homework desk", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test.beforeEach(async ({ page }) => {
    await page.route("**/api/ai/page", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "daily_ai_budget_reached" }) }));
    await page.goto("/v2/desk");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test("opens the sample, writes working, copies it and keeps it on reload", async ({ page }) => {
    const errors = pageErrors(page);
    const said = page.locator("main > p[role=status]");
    await expect(page.getByRole("heading", { level: 1, name: "Homework desk" })).toBeVisible();

    // F6 moves between the two regions, even before any homework is open.
    await page.keyboard.press("F6");
    await expect(page.getByRole("heading", { level: 2, name: "My working" })).toBeFocused();
    await expect(said).toHaveText("Working");
    await page.keyboard.press("F6");
    await expect(page.getByRole("heading", { level: 2, name: "The homework" })).toBeFocused();
    await expect(said).toHaveText("Reading");

    // Open the sample with the keyboard.
    const sample = page.getByRole("button", { name: "Open the sample document" });
    await sample.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 2, name: "Sample: quadratic functions" })).toBeFocused();
    expect(await axeProblems(page)).toEqual([]);

    await page.keyboard.press("F6");
    await expect(page.getByRole("heading", { level: 2, name: "My working" })).toBeFocused();
    await expect(page.getByText("For: Sample: quadratic functions")).toBeVisible();
    // With nothing written yet, sending asks for a step first.
    const copy = page.getByRole("button", { name: "Copy for WhatsApp" });
    await copy.focus();
    await page.keyboard.press("Enter");
    await expect(said).toHaveText("Add a step first.");

    const field = page.getByRole("textbox", { name: "New step" });
    await field.focus();
    await page.keyboard.type("2x + 4 = 10");
    await page.keyboard.press("Enter");
    await page.keyboard.type("2x = 6");
    await page.keyboard.press("Enter");
    const steps = page.getByRole("list", { name: "Steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(2);

    await copy.focus();
    await page.keyboard.press("Enter");
    await expect(said).toHaveText("Copied. Paste it in WhatsApp for your teacher.");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    // The Windows clipboard turns each line end into CR LF.
    const lines = text.split(/\r?\n/);
    expect(lines.slice(0, 3)).toEqual(["Homework: Sample: quadratic functions", "Step 1: 2x + 4 = 10", "Step 2: 2x = 6 (follows from step 1)"]);
    expect(lines[3]).toMatch(/^Sent from Unseen at \d\d:\d\d, \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(await axeProblems(page)).toEqual([]);

    await page.reload();
    await expect(page.getByText("For: Sample: quadratic functions")).toBeVisible();
    await expect(steps).toHaveCount(2);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await tooWide(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
