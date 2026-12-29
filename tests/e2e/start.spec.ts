import { expect, test, type Page } from "@playwright/test";
import { axeProblems, pageErrors } from "./helpers";

/** The guided first run: five steps, each one skippable, and a done view kept on reload. */
test.describe("first run", () => {
  const said = (page: Page) => page.locator("main p[role=status]");
  const stepHeading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name });

  test.beforeEach(async ({ page }) => {
    await page.goto("/start");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForLoadState("networkidle");
  });

  test("each step passes axe", async ({ page }) => {
    const errors = pageErrors(page);
    const titles = ["Welcome", "Headphones", "Your first graph", "A cloud story", "Where next"];
    for (const [i, title] of titles.entries()) {
      await expect(stepHeading(page, title)).toBeVisible();
      await expect(page.getByText(`Step ${i + 1} of 5`, { exact: true })).toBeVisible();
      expect(await axeProblems(page)).toEqual([]);
      await page.getByRole("button", { name: i === 4 ? "Finish" : "Next", exact: true }).click();
    }
    await expect(stepHeading(page, "You have done the first run")).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("keyboard only: choose a voice, skip through all five steps, reload shows the done view", async ({ page }) => {
    await page.keyboard.press("Tab");
    const own = page.getByRole("button", { name: "My own screen reader" });
    await own.focus();
    await page.keyboard.press("Enter");
    await expect(said(page)).toHaveText(/your own screen reader/);
    for (const [i, title] of ["Headphones", "Your first graph", "A cloud story", "Where next"].entries()) {
      await page.keyboard.press("s");
      await expect(stepHeading(page, title)).toBeFocused();
      await expect(said(page)).toHaveText(`Step ${i + 2} of 5: ${title}.`);
    }
    await expect(page.getByRole("list", { name: "Where next" }).getByRole("link")).toHaveCount(4);
    await page.keyboard.press("s");
    await expect(stepHeading(page, "You have done the first run")).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem("unseen.start.done"))).toBe("1");

    await page.reload();
    await expect(stepHeading(page, "You have done the first run")).toBeVisible();
    await expect(page.getByRole("link", { name: "I am a teacher" })).toHaveAttribute("href", "/teacher");
    await page.getByRole("button", { name: "Start again" }).press("Enter");
    await expect(stepHeading(page, "Welcome")).toBeVisible();
  });

  test("headphones: a no answer gives the swap tip", async ({ page }) => {
    await page.getByRole("button", { name: "Skip this step" }).click();
    await page.getByRole("button", { name: "Play left then right" }).click();
    await page.getByRole("button", { name: "No" }).click();
    await expect(said(page)).toHaveText(/swapping/);
  });
});
