import { expect, test } from "@playwright/test";

test.describe("learn (F39, F40)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("search finds a topic by a spoken style phrase", async ({ page }) => {
    await page.goto("/learn");
    await page.getByLabel("Find a topic").fill("grade 11 hyperbola");
    await expect(page.locator("#search-count")).toContainText("found", { timeout: 20_000 });
    await page.getByRole("link", { name: /The hyperbola/ }).first().click();
    await page.waitForURL(/\/learn\/g11-math-hyperbola/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("hyperbola", { timeout: 15_000 });
  });

  test("search finds a topic by its Urdu name (ADR-063)", async ({ page }) => {
    await page.goto("/learn");
    await page.getByLabel("Find a topic").fill("گیارہویں جماعت قطع زائد");
    await expect(page.locator("#search-count")).toContainText("found", { timeout: 20_000 });
    await expect(page.getByRole("link", { name: /The hyperbola/ }).first()).toBeVisible();
  });

  test("a practice task is worked and graded by keyboard, and progress is kept", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/learn/g9-math-quadratic-graphs");
    await page.getByRole("button", { name: "Mark as studied" }).click();
    await expect(page.getByRole("button", { name: "Studied" })).toBeDisabled();

    await page.getByRole("button", { name: "Practise" }).first().click();
    await page.getByRole("button", { name: "Start" }).click();
    const area = page.getByRole("application");
    await expect(area).toBeFocused();
    await page.keyboard.press("m");
    await page.keyboard.press("Control+Enter");
    await expect(page.locator(".runner-result")).toContainText(/Score \d+ out of 100/);
    await expect(page.locator(".practice-record").first()).toContainText("1 attempt");

    // Progress lives in this browser: the index shows the topic as started.
    await page.goto("/learn");
    await expect(page.getByRole("link", { name: /Continue|Quadratic graphs/ }).first()).toBeVisible();
    await expect(page.locator(".topic-card.stage-practising")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("hints climb the ladder and are listed", async ({ page }) => {
    await page.goto("/learn/g9-math-quadratic-graphs");
    await page.getByRole("button", { name: "Practise" }).first().click();
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Nudge" }).click();
    await page.getByRole("button", { name: "Hint", exact: true }).click();
    await expect(page.getByRole("list", { name: "Hints you asked for" }).getByRole("listitem")).toHaveCount(2);
  });

  test("a test link without a class asks the student to join first", async ({ page }) => {
    await page.goto("/learn/class/test/00000000-0000-0000-0000-000000000000");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Join your class first");
  });
});

test.describe("walking a flowchart (F19)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("arrow keys walk the flowchart to the decision and the answer scores full marks", async ({ page }) => {
    await page.goto("/learn/g9-cs-flowcharts");
    await page.getByRole("button", { name: "Practise" }).first().click();
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByRole("application")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Control+Enter");
    await expect(page.locator(".runner-result")).toContainText("Everything is right");
  });
});

test.describe("textbook to audio book (F30)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("opens a PDF in the browser and plans the pages", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/book");
    await page.getByLabel("Textbook PDF").setInputFiles("tests/e2e/fixtures/textbook.pdf");
    await expect(page.getByText("This PDF has 2 pages.")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Read 2 pages" })).toBeEnabled();
    await page.getByLabel("Pages", { exact: true }).fill("2-9");
    await expect(page.getByText("This PDF has pages 1 to 2.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Read the pages" })).toBeDisabled();
    expect(errors).toEqual([]);
  });
});
