import { expect, test, type Page } from "@playwright/test";
import { opened, pageErrors, shown } from "./helpers";

test("Explore by keyboard: start, move, stop with Escape, focus comes back", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("/explore?preset=preset-cubic");
  const start = page.getByRole("button", { name: "Start exploring" });
  await start.focus();
  await page.keyboard.press("Enter");
  const app = page.getByRole("application");
  await expect(app).toBeFocused();
  const before = await page.locator("main [class*=reading] p").first().innerText();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.locator("main [class*=reading] p").first().innerText()).not.toBe(before);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start exploring" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("the menu opens from the keyboard and Escape closes it back onto its button", async ({ page }) => {
  await page.goto("/learn");
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#site-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(page.locator("#site-menu")).toBeHidden();
});

test("Equation: the demo, Make diagram, then the same diagram in the sound explorer", async ({ page }) => {
  await page.goto("/equation");
  await page.getByRole("button", { name: "Use the demo equation" }).click();
  await page.getByRole("button", { name: "Make diagram" }).click();
  const heading = page.locator("#eq-result-h");
  await expect(heading).toBeFocused();
  // Print maths for the eye, words for the ear, and the same name on both pages.
  await expect(heading).toContainText("Parabola y = x\u00b2 \u2212 4");
  await page.getByRole("button", { name: "Hear it in the sound explorer" }).click();
  await expect(page).toHaveURL(/\/explore\?local=1/);
  await expect(page.getByRole("heading", { level: 1, name: "Parabola y equals x squared minus 4" })).toBeVisible();
});

test("Equation: a problem is said beside its field and focus goes to it", async ({ page }) => {
  await page.goto("/equation");
  await page.getByLabel("Equation 1").fill("y = 2 +* x");
  await page.getByRole("button", { name: "Make diagram" }).click();
  await expect(page.getByLabel("Equation 1")).toBeFocused();
  await expect(page.locator("#eq-0-err")).toContainText("Cannot read");
});

test("a topic's practice: hint, mark, submit, graded on this device", async ({ page }) => {
  await page.goto("/learn/g9-math-quadratic-graphs");
  // The page is awake once the Lab can start.
  await expect(page.getByRole("button", { name: "Start exploring" })).toBeEnabled();
  await page.getByRole("button", { name: /^Practise/ }).first().click();
  await expect(page.getByText(/Practice task 1 of/)).toBeVisible();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Hint 1" }).click();
  await expect(page.getByLabel("Hints you asked for")).toContainText("Hint 1");
  await page.getByRole("application").press("m");
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Saved on this device")).toBeVisible();
  await expect(page.getByRole("button", { name: /Retry this item|Next task|Next topic/ }).first()).toBeVisible();
});

test("3D surfaces by keyboard: the field answers, and Escape leads back to the button that began", async ({ page }) => {
  await page.goto("/surface");
  // Print maths for the eye, words for the ear.
  await expect(page.locator("#surface-h")).toContainText("z = x\u00b2 + y\u00b2");
  const start = page.getByRole("button", { name: "Explore this surface" });
  await start.press("Enter");
  const field = page.getByRole("application", { name: /^Surface z equals x squared plus y squared\./ });
  await expect(field).toBeFocused();
  const reading = page.locator("main [class*=reading]").first();
  const before = await reading.innerText();
  await page.keyboard.press("ArrowRight");
  await expect(reading).not.toHaveText(before);
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
});

test("Back returns focus to the link that was used", async ({ page }) => {
  await page.goto("/learn");
  // Before the scripts are awake a link is the browser's own, and so is the way back.
  await opened(page);
  const link = page.getByRole("link", { name: /^Start: / }).first();
  const name = (await link.getAttribute("aria-label"))!;
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/learn\/g/);
  await page.goBack();
  await expect(page.getByRole("link", { name, exact: true }).first()).toBeFocused();
});

test("a link to a part of another page puts the focus on the heading of that part", async ({ page }) => {
  await page.goto("/photo");
  await page.getByRole("link", { name: "How the data is kept" }).click();
  await expect(page).toHaveURL(/\/privacy#how-long$/);
  const part = page.getByRole("heading", { name: "How long we keep it" });
  await expect(part).toBeFocused();
  await expect(part).toBeInViewport();
});

test.describe("a wrong address, before or without a script", () => {
  test.use({ javaScriptEnabled: false });
  for (const path of ["/no-such-page", "/learn/no-such-topic"])
    test(path, async ({ page }) => {
      expect((await page.goto(path))!.status()).toBe(404);
      await expect(page).toHaveTitle("This page is not here: Unseen");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page is not here");
      await expect(page.getByRole("banner")).toBeVisible();
      await expect(page.getByRole("list", { name: "Ways on" }).getByRole("link")).toHaveCount(3);
    });
});

test("a page that breaks keeps the header, takes the focus and comes back with Try again", async ({ page }) => {
  await page.goto("/challenge");
  await page.getByRole("button", { name: "Start with the graph hidden" }).click();
  await roundBegins(page);
  await page.evaluate(() => {
    const whole = Array.prototype.flatMap;
    Array.prototype.flatMap = () => {
      throw new Error("broken by the test");
    };
    Object.assign(window, { mend: () => (Array.prototype.flatMap = whole) });
  });
  await page.keyboard.press("Space");
  await expect(page.getByRole("heading", { name: "This page stopped working" })).toBeFocused();
  await expect(page.getByRole("banner")).toBeVisible();
  await page.evaluate(() => void (window as unknown as { mend: () => void }).mend());
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Listening game" })).toBeFocused();
});

const roundBegins = (page: Page) => expect(page.getByRole("button", { name: "Lock my guess" })).toBeEnabled({ timeout: 25_000 });

test("The Listening game by keyboard: the graph is hidden, the guess is scored, the true curve is whole", async ({ page }) => {
  const errors = pageErrors(page);
  await page.goto("/challenge");
  const plot = page.locator("main figure svg");
  await expect(plot).toBeVisible();
  await page.getByRole("button", { name: "Start with the graph hidden" }).click();
  // The plot leaves, and the focus goes into the field where a screen reader passes the arrow keys on.
  await expect(plot).toHaveCount(0);
  await expect(page.getByRole("application")).toBeFocused();
  await roundBegins(page);
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
  // The keys that would give the answer away are refused, and the list does not offer them.
  await page.keyboard.press("l");
  await expect(page.locator("main > [aria-live=assertive]")).toContainText("Not in the challenge");
  await expect(page.locator("details li")).not.toContainText(["key point"]);
  await page.keyboard.press("Space");

  await expect(page.getByRole("heading", { name: /^\d+ out of 100$/ })).toBeFocused();
  await expect(shown(page, /You searched from x equals minus 2 to x equals 0/)).toBeVisible();
  await expect(shown(page, "Your search path")).toBeVisible();
  // A line that draws itself must not also keep its width on screen: its dashes would tear it apart.
  const torn = await page.locator("main figure svg [pathLength]").evaluateAll((lines) => lines.filter((l) => getComputedStyle(l).vectorEffect !== "none").length);
  expect(torn).toBe(0);
  await page.getByRole("button", { name: "Stop the reveal" }).click();
  await expect(page.getByRole("button", { name: /^Hear the reveal again/ })).toBeFocused();
  // The reveal belongs to the round that was played: another choice changes nothing on the plot.
  const curve = page.locator("main figure svg [class*=realCurve]");
  const drawn = await curve.getAttribute("d");
  await page.getByRole("radio", { name: /where two waves meet/ }).check();
  await expect(curve).toHaveAttribute("d", drawn!);

  // Play again is the same challenge. Escape stops it from the first word on and keeps no score; the
  // focus is back on the button that starts the next one.
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(page.getByRole("application")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radio", { name: /the lowest point of a curve/ })).toBeChecked();
  await expect(page.getByRole("button", { name: "Start with the graph hidden" })).toBeFocused();
  await expect(page.getByRole("heading", { name: /out of 100/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe("The Listening game on a phone, in a blackout", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a finger across the dark moves the point, and nothing behind the dark can be reached", async ({ page }) => {
    await page.goto("/challenge");
    await page.getByText("Black out the whole screen during the round").tap();
    await page.getByRole("button", { name: "Start with the graph hidden" }).tap();
    const dark = page.getByRole("dialog", { name: "Blackout" });
    await expect(dark.getByRole("application")).toBeFocused();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("heading", { name: "Listening game" })).toBeHidden();
    await expect(dark.getByRole("button", { name: "Lock my guess" })).toBeEnabled({ timeout: 25_000 });
    // Halfway across the screen is halfway along x: the lowest point of this curve.
    await page.touchscreen.tap(195, 300);
    await dark.getByRole("button", { name: "Lock my guess" }).tap();
    await expect(page.getByRole("heading", { name: "100 out of 100" })).toBeFocused();
    await expect(page.getByRole("banner")).toBeVisible();
  });
});
