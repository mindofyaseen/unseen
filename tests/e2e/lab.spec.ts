import { expect, test } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

test.use({ viewport: { width: 1440, height: 900 } });

const serious = (v: { impact?: string | null }) => v.impact === "serious" || v.impact === "critical";

test("Explore shows the relief plate behind a keyboard lab and stays accessible", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/reference/explore");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await expect(page.getByRole("application").first()).toBeFocused();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
  await expect(page.locator(".stage-canvas")).toHaveAttribute("aria-hidden", "true", { timeout: 15_000 });
  await expect(page.locator(".diagram-stage .stage-view")).toHaveAttribute("aria-hidden", "true");
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter(serious).map((v) => `${v.impact} ${v.id}`)).toEqual([]);
  expect(errors).toEqual([]);
});

test("the blindfold is truly black, and the reveal shows the plate afterwards", async ({ page }) => {
  await page.goto("/reference/challenge");
  await page.getByRole("button", { name: "Start blindfolded" }).click();
  await expect(page.getByRole("application").first()).toBeVisible();
  // Nothing on the stage can reveal the answer while playing.
  await expect(page.locator(".diagram-stage")).toHaveCount(0);
  await expect(page.locator(".stage-view")).toHaveCount(0);
  // Keys are ignored during the spoken countdown, so keep trying to lock until "go" has passed.
  await expect(async () => {
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: /Your result/ })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.locator(".diagram-stage .stage-view")).toHaveAttribute("aria-hidden", "true");
});
