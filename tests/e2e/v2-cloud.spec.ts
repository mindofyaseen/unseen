import { expect, test, type Page } from "@playwright/test";
import { axeProblems, pageErrors, tooWide } from "./helpers";

/** AWS Playground by Ear: levels in a tab list, a keyboard build with spoken links and a mentor. */
test.describe("aws playground by ear", () => {
  const said = (page: Page) => page.locator("main p[role=status]");
  const STORIES = ["rental-computer", "warehouse", "corner-shop", "token-line"];

  /** Opens the page with every Level 0 story heard, so Level 1 is open. */
  async function openLevel1(page: Page) {
    await page.goto("/v2/cloud");
    await page.evaluate((ids) => {
      const progress = { storiesHeard: ids, buildsDone: [], buildSteps: {}, crisesSolved: [], examCorrect: [] };
      localStorage.setItem("unseen.v2.cloud", JSON.stringify({ graph: { nodes: [], edges: [] }, progress, level: 1 }));
    }, STORIES);
    await page.reload();
    await expect(page.getByRole("tab", { name: /^Level 1: First Live Build$/ })).toHaveAttribute("aria-selected", "true");
  }

  /** Types into Find a part and presses the Add button of the named part, all by keyboard. */
  async function addByKeyboard(page: Page, query: string, name: string) {
    await page.getByRole("searchbox", { name: "Find a part" }).fill(query);
    const add = page.getByRole("list", { name: "Parts found" }).getByRole("button", { name: `Add ${name}` });
    await add.focus();
    await page.keyboard.press("Enter");
  }

  async function connect(page: Page, from: string, to: string) {
    await page.getByRole("combobox", { name: "From" }).selectOption({ label: from });
    await page.getByRole("combobox", { name: "To" }).selectOption({ label: to });
    await page.getByRole("button", { name: "Connect", exact: true }).focus();
    await page.keyboard.press("Enter");
  }

  test.beforeEach(async ({ page }) => {
    await page.goto("/v2/cloud");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test("passes axe, says why a level is locked and fits a phone", async ({ page }) => {
    const errors = pageErrors(page);
    await expect(page.getByRole("heading", { level: 1, name: "AWS Playground by Ear" })).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
    const locked = page.getByRole("tab", { name: "Level 1: First Live Build, locked" });
    await locked.click();
    await expect(said(page)).toHaveText("Level 1 is locked. Hear every story in level 0.");
    await expect(page.getByRole("tab", { name: /^Level 0/ })).toHaveAttribute("aria-selected", "true");
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await tooWide(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("level 1 adds hosting and connects a visitor by keyboard", async ({ page }) => {
    await openLevel1(page);
    expect(await axeProblems(page)).toEqual([]);
    await addByKeyboard(page, "hosting", "Amplify");
    await expect(said(page)).toHaveText(/^Added Amplify\./);
    await page.getByRole("button", { name: "Add a visitor" }).focus();
    await page.keyboard.press("Enter");
    await expect(said(page)).toHaveText(/^Added Visitor\./);
    await connect(page, "Visitor", "Amplify");
    await expect(said(page)).toHaveText(/^Linked Visitor to Amplify\./);
    await expect(page.getByRole("list", { name: "Your plan" })).toContainText("Visitor, sends work to Amplify");
    expect(await axeProblems(page)).toEqual([]);
  });

  test("a refused link speaks a reason", async ({ page }) => {
    await openLevel1(page);
    await addByKeyboard(page, "hosting", "Amplify");
    await page.getByRole("button", { name: "Add a visitor" }).click();
    await connect(page, "Amplify", "Visitor");
    await expect(said(page)).toHaveText(/^Link refused\. Visitor starts requests\./);
  });

  test("the mentor finds Secrets Manager for a password worry", async ({ page }) => {
    await openLevel1(page);
    const field = page.getByRole("textbox", { name: "Tell me your problem" });
    await field.fill("someone may steal my database password");
    await field.press("Enter");
    const ideas = page.getByRole("list", { name: "Mentor ideas" });
    await expect(ideas.getByRole("button", { name: "Add Secrets Manager" })).toBeVisible();
    await expect(said(page)).toContainText("Secrets Manager");
  });
});
