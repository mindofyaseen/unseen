import { expect, test } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const PAGES = [
  "/",
  "/world",
  "/learn",
  "/learn/g9-math-quadratic-graphs",
  "/learn/g11-physics-projectile-motion",
  "/learn/g10-chem-ethanol",
  "/learn/class",
  "/book",
  "/reference",
  "/reference/explore",
  "/reference/challenge",
  "/reference/photo",
  "/reference/equation",
  "/reference/page-lesson",
  "/reference/surface",
  "/reference/library",
  "/reference/teacher",
  "/reference/join",
  "/reference/homework",
  "/reference/voice",
  "/reference/impact",
];

// These pages talk to the backend at once, so they run only against a deployed environment.
const NEEDS_BACKEND = new Set(["/reference/library", "/reference/teacher"]);

test.describe("every page passes axe with no serious or critical issues", () => {
  for (const path of PAGES) {
    test(path, async ({ page, baseURL }) => {
      test.skip(NEEDS_BACKEND.has(path) && /localhost/.test(baseURL ?? ""), "needs a deployed backend");
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(path);
      await expect(page.locator("main").first()).toBeVisible();
      const axe = await new AxeBuilder({ page }).analyze();
      const bad = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.impact} ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});

test("forced colours use the still picture instead of the 3D", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  await page.mouse.wheel(0, 400);
  await expect(page.locator(".home-stage .stage-view-fallback img")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator(".stage-canvas")).toHaveCount(0);
});

test("world sound is off until asked for, and says its state", async ({ page }) => {
  await page.goto("/");
  const sound = page.getByRole("button", { name: /World sound/ });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect(sound).toHaveText("World sound: on");
});

test("the header does not move when the voice button appears", async ({ page }) => {
  await page.goto("/");
  const before = await page.locator("main#main").boundingBox();
  await expect(page.getByRole("button", { name: "Speak a command" })).toBeVisible();
  const after = await page.locator("main#main").boundingBox();
  expect(after?.y).toBe(before?.y);
});
