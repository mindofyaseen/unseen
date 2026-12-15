import { expect, test } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/**
 * Small machines (tier 1, such as a 4 core CI runner) load the 3D on the first scroll or key.
 * Scroll until the canvas appears, since a scroll before hydration is not heard.
 */
async function engageStage(page: Page) {
  await expect(async () => {
    await page.mouse.wheel(0, 1);
    await expect(page.locator(".stage-canvas")).toHaveAttribute("aria-hidden", "true", { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test.describe(`world page, reduced motion: ${reducedMotion}`, () => {
    test.use({ reducedMotion, viewport: { width: 1440, height: 900 } });

    test("the 3D stage is hidden from assistive technology and the lab works by keyboard", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto("/world");
      await engageStage(page);

      await page.getByRole("button", { name: "Start the sound" }).click();
      await expect(page.getByRole("application")).toBeFocused();
      for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
      await page.keyboard.press("w");
      await expect(page.locator("[aria-live]").filter({ hasText: /at x/ }).first()).toBeAttached();

      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations.map((v) => `${v.impact} ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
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

test.describe("home page", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("lists every station in words, hides the 3D world and passes axe", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("A STEM lab you can hear, touch and print.");
    await expect(page.locator(".station h3")).toHaveCount(5);
    await engageStage(page);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.impact} ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("the 60 second tour downloads the relief with no account", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Hear it in 60 seconds" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download the relief (STL)" }).click();
    expect((await download).suggestedFilename()).toMatch(/^unseen-.+\.stl$/);
    await expect(page.locator(".tour-status")).toContainText("millimetre relief");
  });
});
