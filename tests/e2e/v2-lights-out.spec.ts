import { expect, test, type Page } from "@playwright/test";
import { axeProblems, pageErrors } from "./helpers";

/** Lights Out: a sighted visitor spends two minutes in a blind student's place. */
test.describe("lights out", () => {
  const cover = (page: Page) => page.getByTestId("lights-out-cover");
  const stop = (page: Page) => page.getByRole("button", { name: "Stop and turn the lights on" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/v2/lights-out");
    await page.evaluate(() => localStorage.removeItem("unseen.lightsout.best"));
  });

  test("intro passes axe, task 1 goes dark and Escape turns the lights on", async ({ page }) => {
    const errors = pageErrors(page);
    await expect(page.getByRole("heading", { level: 1, name: "Lights Out" })).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
    await page.getByRole("button", { name: "Start task 1 with the lights off" }).click();
    await expect(cover(page)).toBeVisible();
    await expect(stop(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Find the lowest point of the curve" })).toBeFocused();
    // The task stays in the accessibility tree under the cover.
    await expect(page.getByRole("textbox", { name: "Lowest point, x and then y" })).toBeAttached();
    await page.keyboard.press("Escape");
    await expect(cover(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Lights back on" })).toBeFocused();
    await expect(page.getByText("No, you stopped")).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
    await page.getByRole("button", { name: "Try another task" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lights Out" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("task 2 can be finished with the keyboard alone", async ({ page }) => {
    const start = page.getByRole("button", { name: "Start task 2 with the lights off" });
    await start.focus();
    await page.keyboard.press("Enter");
    await expect(cover(page)).toBeVisible();
    const part = page.getByRole("combobox", { name: "Part" });
    const add = page.getByRole("button", { name: "Add part" });
    const from = page.getByRole("combobox", { name: "Link from" });
    const to = page.getByRole("combobox", { name: "to", exact: true });
    const link = page.getByRole("button", { name: "Link", exact: true });
    const press = async (b: typeof add) => {
      await b.focus();
      await page.keyboard.press("Enter");
    };
    // A wrong part first, so it counts one wrong try.
    await part.selectOption({ label: "Database" });
    await press(add);
    for (const label of ["Visitor", "File storage", "Content delivery network"]) {
      await part.selectOption({ label });
      await press(add);
    }
    await from.selectOption({ label: "Visitor" });
    await to.selectOption({ label: "Content delivery network" });
    await press(link);
    await from.selectOption({ label: "Content delivery network" });
    await to.selectOption({ label: "File storage" });
    await press(link);
    await expect(cover(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Lights back on" })).toBeVisible();
    const results = page.locator("dl");
    await expect(results.getByText("Yes", { exact: true })).toBeVisible();
    await expect(results.getByText("1", { exact: true })).toBeVisible();
    await expect(page.getByText("Your best time")).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
  });
});
