import { expect, test } from "@playwright/test";
import { NIGHT, PAPER, ROUTES, SCREENS, SITE_ROUTES, axeProblems, moving, opened, pageErrors, tooWide } from "./helpers";

test.describe("every page passes axe, stays still and fits every window", () => {
  for (const path of ROUTES)
    test(path, async ({ page }) => {
      const errors = pageErrors(page);
      await page.goto(path);
      await expect(page.locator("main").first()).toBeVisible();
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

test("Lessons are there before the scripts, which change nothing you hold on to, and a reload keeps your place", async ({ page }) => {
  const lessons = page.locator('ol a[href^="/learn/"]');
  const lesson = lessons.nth(20);
  /** How far down the window the lesson stands. */
  const place = () => lesson.evaluate((el) => Math.round(el.getBoundingClientRect().top));
  let wake = () => {};
  const asleep = new Promise<void>((go) => (wake = go));
  await page.route(/\/_next\/static\/.*\.js/, async (r) => {
    await asleep;
    await r.continue();
  });
  await page.goto("/learn", { waitUntil: "commit" });
  await expect(lessons).toHaveCount(60);
  // With its styles and its letters, and still without a script.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await lesson.focus();
  const before = await place();
  wake();
  await opened(page);
  await expect(lesson).toBeFocused();
  expect(Math.abs((await place()) - before)).toBeLessThanOrEqual(1);
  await page.reload();
  await opened(page);
  expect(Math.abs((await place()) - before)).toBeLessThanOrEqual(1);
});

test("filters in the address of Lessons count from the first picture after Back", async ({ page }) => {
  await page.goto("/learn?level=university");
  await opened(page);
  const topics = page.getByRole("list", { name: "Topics" }).getByRole("listitem");
  const some = await topics.count();
  expect(some).toBeGreaterThan(0);
  expect(some).toBeLessThan(60);
  await topics.first().getByRole("link").click();
  await expect(page).toHaveURL(/\/learn\/[a-z]/);
  // Every number of topics that is drawn from now on.
  await page.evaluate(() => {
    const seen = new Set<number>();
    const look = () => {
      const n = document.querySelectorAll('ol a[href^="/learn/"]').length;
      if (location.pathname === "/learn" && n) seen.add(n);
      requestAnimationFrame(look);
    };
    look();
    Object.assign(window, { seen });
  });
  await page.goBack();
  await expect(topics.first().getByRole("link")).toBeFocused();
  expect(await page.evaluate(() => [...(window as unknown as { seen: Set<number> }).seen])).toEqual([some]);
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
  // Well into the page: from the first step down, one step up would be the top again.
  // Chromium may still be animating the wheel steps above; one that lands after scrollTo would undo it.
  // So wait until the page has stood still for a moment at 600 before the step up.
  const settled = () =>
    page.evaluate(
      () =>
        new Promise<number>((done) => {
          let last = -1;
          let still = 0;
          const tick = () => {
            if (scrollY === last) still++;
            else still = 0;
            last = scrollY;
            if (still >= 10) done(Math.round(scrollY));
            else requestAnimationFrame(tick);
          };
          tick();
        }),
    );
  await settled();
  await page.evaluate(() => scrollTo({ top: 600, behavior: "instant" }));
  await expect.poll(settled).toBe(600);
  await page.mouse.wheel(0, -120);
  await expect.poll(top).toBeGreaterThan(60);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(480);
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
