import { expect, test } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test.describe(`world page, reduced motion: ${reducedMotion}`, () => {
    test.use({ reducedMotion, viewport: { width: 1440, height: 900 } });

    test("the 3D stage is hidden from assistive technology and the lab works by keyboard", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto("/world");
      await expect(page.locator(".stage-canvas")).toHaveAttribute("aria-hidden", "true", { timeout: 15_000 });

      await page.getByRole("button", { name: "Start the sound" }).click();
      await expect(page.getByRole("application")).toBeFocused();
      for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
      await page.keyboard.press("w");
      await expect(page.locator("[aria-live]").filter({ hasText: /at x/ }).first()).toBeAttached();

      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations.map((v) => `${v.impact} ${v.id}`)).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}

test("skip links come first", async ({ page }) => {
  await page.goto("/world");
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toHaveText("Skip to main content");
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toHaveText("Skip to the lab");
});
