import { expect, test, type Page } from "@playwright/test";
import { axeProblems, pageErrors } from "./helpers";

/** The cloud practice track: the notice first, a guess before each reveal and progress kept on the device. */
test.describe("cloud practice track", () => {
  const said = (page: Page) => page.locator("main p[role=status]");

  test.beforeEach(async ({ page }) => {
    await page.goto("/v2/cloud/track");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test("says the notice and passes axe", async ({ page }) => {
    const errors = pageErrors(page);
    await expect(page.getByRole("heading", { level: 1, name: "Cloud practice track" })).toBeVisible();
    await expect(said(page)).toHaveText(/This is practice only/);
    expect(await axeProblems(page)).toEqual([]);
    await page.getByRole("button", { name: "Start a session" }).click();
    await expect(page.getByRole("radio").first()).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("answers one question by keyboard and hears the explanation", async ({ page }) => {
    await page.getByRole("button", { name: "Start a session" }).click();
    await expect(page.getByRole("heading", { name: "Question 1 of 5" })).toBeFocused();
    await expect(said(page)).toHaveText(/^Question 1 of 5\./);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect(page.getByRole("radio").first()).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "My guess" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(said(page)).toHaveText(/^(Right|Not quite)\./);
    await expect(page.getByRole("button", { name: "Next question" })).toBeFocused();
    expect(await axeProblems(page)).toEqual([]);
    await page.keyboard.press("Enter");
    await expect(said(page)).toHaveText(/^Question 2 of 5\./);
    const saved = await page.evaluate(() => localStorage.getItem("unseen.v2.track"));
    expect(saved).toContain("\"cards\"");
  });
});
