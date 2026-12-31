import { expect, test, type Page } from "@playwright/test";
import { axeProblems, pageErrors } from "./helpers";

/** The judges' demo: six stops by keyboard only, each one passes axe, and the done view is kept on reload. */
test.describe("demo path", () => {
  const said = (page: Page) => page.locator("main p[role=status]").first();
  const stopHeading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name, exact: true });
  const heard = (page: Page) => page.locator("[data-demo-heard]");
  const press = async (page: Page, name: string) => {
    const b = page.getByRole("button", { name, exact: true });
    await b.focus();
    await page.keyboard.press("Enter");
  };
  const next = async (page: Page, title: string, index: number) => {
    await press(page, "Next");
    await expect(stopHeading(page, title)).toBeFocused();
    await expect(said(page)).toHaveText(`Step ${index} of 6: ${title}.`);
  };

  test.beforeEach(async ({ page }) => {
    await page.goto("/demo");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForLoadState("networkidle");
  });

  test("keyboard only through all six stops", async ({ page }) => {
    const errors = pageErrors(page);
    await expect(stopHeading(page, "Lights out")).toBeVisible();
    await expect(page.getByRole("link", { name: "Try Lights Out, two minutes" })).toHaveAttribute("href", "/v2/lights-out");
    await press(page, "Do it for me");
    await expect(heard(page)).toContainText("The screen goes dark");
    expect(await axeProblems(page)).toEqual([]);

    await next(page, "A document by ear", 2);
    await press(page, "Do it for me");
    await expect(heard(page)).toContainText("quadratic");
    await expect(page.getByRole("button", { name: "Open the sample document" })).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);

    await next(page, "Math working", 3);
    await press(page, "Do it for me");
    await expect(heard(page)).toContainText("No step was found wrong");
    await expect(page.getByText("x = 3", { exact: true }).first()).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);

    await next(page, "Hear a cloud plan breathe", 4);
    await expect(page.locator("[data-demo-summary]")).toContainText("The echo comes sooner");
    await press(page, "Play before and after a cache");
    await expect(heard(page)).toContainText("The echo comes sooner");
    await expect(page.getByRole("link", { name: "Open the Cloud studio" })).toHaveAttribute("href", "/v2/cloud/studio");
    await expect(page.locator("[data-demo-studio]")).toContainText("The school audio library");
    await press(page, "Hear the studio steps");
    await expect(heard(page)).toContainText("The coach needs a connection");
    expect(await axeProblems(page)).toEqual([]);

    await press(page, "Next");
    await expect(stopHeading(page, "Outage drill")).toBeFocused();
    await press(page, "Hear the briefing");
    await expect(heard(page)).not.toBeEmpty();
    await press(page, "Apply the fix");
    await expect(page.locator("[data-demo-result]")).toContainText("Calm again.");
    expect(await axeProblems(page)).toEqual([]);

    await page.getByRole("heading", { level: 2, name: "Outage drill" }).focus();
    await page.keyboard.press("s");
    await expect(stopHeading(page, "What is real")).toBeFocused();
    await expect(said(page)).toHaveText("Step 6 of 6: What is real.");
    await expect(page.getByText("No blind student has tested Unseen yet", { exact: false })).toBeVisible();
    for (const href of ["/start", "/v2/cloud", "/teacher", "/help"]) await expect(page.locator(`main a[href="${href}"]`)).toHaveCount(1);
    expect(await axeProblems(page)).toEqual([]);

    await press(page, "Finish");
    await expect(stopHeading(page, "You have seen the demo")).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem("unseen.demo.done"))).toBe("1");
    expect(await axeProblems(page)).toEqual([]);

    await page.reload();
    await expect(stopHeading(page, "You have seen the demo")).toBeVisible();
    await press(page, "4. Hear a cloud plan breathe");
    await expect(stopHeading(page, "Hear a cloud plan breathe")).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("N and B move between stops, as a screen reader user tries first", async ({ page }) => {
    await page.goto("/demo");
    await stopHeading(page, "Lights out").focus();
    await page.keyboard.press("n");
    await expect(said(page)).toHaveText("Step 2 of 6: A document by ear.");
    await page.keyboard.press("b");
    await expect(said(page)).toHaveText("Step 1 of 6: Lights out.");
  });
});
