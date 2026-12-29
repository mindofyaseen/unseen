import { expect, test, type Page } from "@playwright/test";
import { axeProblems, pageErrors, tooWide } from "./helpers";

/** The math scratchpad: steps typed in, checked after each one, read back on Alt keys and kept on reload. */
test.describe("math scratchpad", () => {
  const said = (page: Page) => page.locator("main p[role=status]");
  const field = (page: Page) => page.getByRole("textbox", { name: "New step" });
  const steps = (page: Page) => page.getByRole("list", { name: "Steps" }).getByRole("listitem");

  async function addStep(page: Page, text: string) {
    await field(page).fill(text);
    await field(page).press("Enter");
  }

  test.beforeEach(async ({ page }) => {
    await page.goto("/v2/scratchpad");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test("passes axe and fits a phone", async ({ page }) => {
    const errors = pageErrors(page);
    await expect(page.getByRole("heading", { level: 1, name: "Math scratchpad" })).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
    await addStep(page, "2x + 3 = 7");
    await expect(steps(page)).toHaveCount(1);
    expect(await axeProblems(page)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await tooWide(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("checks each step, reads one back, undoes and keeps steps on reload", async ({ page }) => {
    await addStep(page, "2x + 3 = 7");
    await expect(said(page)).toHaveText("Step 1 added.");
    await addStep(page, "2x = 4");
    await expect(said(page)).toHaveText("Step 2 added. This step follows from the last one.");
    await addStep(page, "x = 2");
    await expect(said(page)).toHaveText("Step 3 added. This step follows from the last one.");
    await expect(steps(page)).toHaveCount(3);
    await expect(steps(page).nth(1)).toHaveAccessibleName("Step 2: 2 x, equals 4");

    await addStep(page, "x = 3");
    await expect(said(page)).toHaveText("Step 4 added. This step does not follow. Try x = 2.");

    await page.keyboard.press("Alt+2");
    await expect(said(page)).toHaveText("Step 2: 2 x, equals 4");

    // Ctrl+Z belongs to the field while focus is in it, so leave the field first.
    await page.getByRole("button", { name: "Check my steps" }).focus();
    await page.keyboard.press("Control+z");
    await expect(steps(page)).toHaveCount(3);
    await expect(said(page)).toHaveText("Undone. 3 steps.");

    await page.reload();
    await expect(steps(page)).toHaveCount(3);
    await expect(steps(page).nth(2)).toContainText("x = 2");
  });

  test("clear all asks inline first, and undo brings the steps back", async ({ page }) => {
    await addStep(page, "2x = 4");
    await addStep(page, "x = 2");
    await page.getByRole("button", { name: "Clear all steps" }).click();
    await page.getByRole("button", { name: "Keep my steps" }).click();
    await expect(steps(page)).toHaveCount(2);
    await page.getByRole("button", { name: "Clear all steps" }).click();
    await page.getByRole("button", { name: "Yes, clear all steps" }).click();
    await expect(page.getByText("No steps yet.")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(steps(page)).toHaveCount(2);
  });
});
