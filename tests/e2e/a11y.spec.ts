import { expect, test } from "@playwright/test";
import { NIGHT, PAPER, ROUTES, SCREENS, SITE_ROUTES, axeProblems, moving, pageErrors, tooWide } from "./helpers";

test.describe("every page passes axe, stays still and fits every window", () => {
  for (const path of ROUTES)
    test(path, async ({ page }) => {
      const errors = pageErrors(page);
      await page.goto(path);
      await expect(page.locator("main").first()).toBeVisible();
      await page.waitForTimeout(500);
      expect.soft(await axeProblems(page), "serious or critical axe findings").toEqual([]);
      // Nothing moves by itself. Home's opening point is the one exception: it is the film.
      if (path !== "/") expect.soft(await moving(page), "moving with nobody touching the page").toEqual([]);
      for (const [width, height] of SCREENS) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(60);
        expect.soft(await tooWide(page), `wider than ${width} by ${height}`).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
});

test.describe("every page in light mode", () => {
  for (const path of SITE_ROUTES)
    test(path, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("unseen.lights", "true"));
      await page.goto(path);
      await expect(page.locator("main").first()).toBeVisible();
      // Paper from the first paint, not after the scripts have run.
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(PAPER);
      await page.waitForTimeout(500);
      expect(await axeProblems(page)).toEqual([]);
    });
});

test("the light you choose holds from page to page, and no page changes it", async ({ page }) => {
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto("/privacy");
  expect(await ground()).toBe(NIGHT);
  await page.getByRole("button", { name: "Light mode" }).click();
  await expect.poll(ground).toBe(PAPER);
  const main = page.getByRole("navigation", { name: "Main" });
  for (const name of ["Hear a graph", "Lessons", "For teachers"]) {
    await main.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await ground(), name).toBe(PAPER);
  }
  await page.reload();
  expect(await ground()).toBe(PAPER);
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect.poll(ground).toBe(NIGHT);
  // Home's film has light of its own in one picture; leaving it, the choice is there again.
  await page.goto("/#make");
  await expect(page.locator("html")).toHaveAttribute("data-world", "paper");
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await main.getByRole("link", { name: "Make a graph" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Make a graph" })).toBeVisible();
  await expect.poll(ground).toBe(NIGHT);
});

test("the menu bar goes as you read down and is back when you scroll up", async ({ page }) => {
  await page.goto("/learn");
  const top = () => page.locator(".site-header").evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
  /** One step further down the page, as you read. */
  const readOn = async () => {
    await page.mouse.wheel(0, 120);
    return top();
  };
  await expect(page.getByRole("heading", { level: 1, name: "Lessons" })).toBeVisible();
  await expect.poll(readOn).toBeLessThanOrEqual(0);
  await page.mouse.wheel(0, -120);
  await expect.poll(top).toBeGreaterThan(60);
  // After a reload further down it stands over the page on a ground of its own, and it goes as you read on.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-bar", "over");
  await expect.poll(readOn).toBeLessThanOrEqual(0);
  // The keyboard reaches it wherever the page stands.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Unseen", exact: true })).toBeFocused();
  await expect.poll(top).toBeGreaterThan(60);
});

test("on a phone every page is exactly as wide as the screen", async ({ browser }) => {
  // A phone makes the whole page smaller when anything runs over its edge, also something that only passes
  // by, like the opening's wave. Without scripts, so whatever the styles move is there the whole time.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, javaScriptEnabled: false });
  const page = await context.newPage();
  for (const path of SITE_ROUTES) {
    await page.goto(path);
    expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), path).toEqual([390, 390]);
  }
  await context.close();
});

test("every page is dark before any script runs", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const path of ["/", "/explore", "/learn", "/privacy"]) {
    await page.goto(path);
    await expect(page.locator("body")).toHaveCSS("background-color", NIGHT);
  }
  await context.close();
});

test("reduced motion keeps the stage still and the film readable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-stage", "still");
  await expect(page.locator("h1").first()).toBeVisible();
  await expect.poll(() => moving(page)).toEqual([]);
});

test("forced colours keep the plot, the point and focus visible", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/explore");
  // The plot's own lines (LabPlot's line group), not a decorative or clip path.
  const line = page.locator("main figure svg [class*='lines'] path").first();
  await expect(line).toBeVisible();
  const stroke = await line.evaluate((el) => getComputedStyle(el).stroke);
  expect(stroke).not.toBe("none");
  await page.keyboard.press("Tab");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);
  expect(outline).not.toBe("none");
});
