import { expect, test, type Page } from "@playwright/test";
import { axeProblems, pageErrors } from "./helpers";

/** Student made tours: two stops with notes, a link that carries them and the first note said on open. */
test.describe("tour maker", () => {
  const said = (page: Page) => page.locator("main p[role=status]");

  async function addStop(page: Page, x: string, y: string, note: string) {
    await page.getByLabel("x", { exact: true }).fill(x);
    await page.getByLabel("y", { exact: true }).fill(y);
    await page.getByLabel("Note").fill(note);
    await page.getByRole("button", { name: "Add a stop here" }).click();
  }

  test("makes a tour with two stops, opens its link and hears the first note", async ({ page }) => {
    const errors = pageErrors(page);
    await page.goto("/v2/tour-maker");
    await expect(page.getByRole("heading", { level: 1, name: "Tour maker" })).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);

    await addStop(page, "1", "2", "Here the curve starts.");
    await expect(said(page)).toHaveText("Stop 1 added at x 1, y 2.");
    await addStop(page, "3", "4", "Here it turns.");
    const stops = page.getByRole("list", { name: "Stops" }).getByRole("listitem");
    await expect(stops).toHaveCount(2);
    await page.getByRole("button", { name: "Remove stop 2" }).click();
    await expect(stops).toHaveCount(1);
    await addStop(page, "3", "4", "Here it turns.");
    await expect(stops).toHaveCount(2);

    await page.getByRole("button", { name: "Copy my tour link" }).click();
    const link = await page.getByLabel("Tour link").inputValue();
    expect(link).toContain("/v2/tour-maker#tour=");
    expect(await axeProblems(page)).toEqual([]);

    await page.goto("about:blank");
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "My tour: stop 1 of 2" })).toBeVisible();
    await expect(said(page)).toHaveText("Stop 1 of 2. Here the curve starts.");
    expect(await axeProblems(page)).toEqual([]);
    await page.getByRole("button", { name: "Next stop" }).click();
    await expect(said(page)).toHaveText("Stop 2 of 2. Here it turns. That is the end of the tour.");
    await page.getByRole("button", { name: "Previous stop" }).click();
    await expect(said(page)).toHaveText("Stop 1 of 2. Here the curve starts.");
    expect(errors).toEqual([]);
  });

  test("says a damaged link plainly", async ({ page }) => {
    await page.goto("/v2/tour-maker#tour=bm90IGpzb24");
    await expect(page.locator("main").getByRole("alert")).toHaveText(/This tour link is damaged/);
  });
});
