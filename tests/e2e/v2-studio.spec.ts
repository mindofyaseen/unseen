import { expect, test, type Page, type Route } from "@playwright/test";
import { missionById } from "@/core/v2/cloud/coach";
import { axeProblems, pageErrors, tooWide } from "./helpers";

const library = missionById("audio-library")!;
const asked: { mode: string; rung?: number }[] = [];

/** Answers the coach by mode, as the deployed server would. The challenge words come a little later. */
async function mockCoach(page: Page) {
  await page.route("**/api/cloud-coach", async (route: Route) => {
    const body = route.request().postDataJSON() as { mode: string; rung?: number; question?: string };
    asked.push({ mode: body.mode, rung: body.rung });
    const reply: Record<string, unknown> = {
      ask: { answer: body.rung ? `Coach hint ${body.rung}. Think about distance.` : "Coach says this part answers every visitor.", outcome: "answered" },
      build: { graph: library.plan, done: ["Added CloudFront."], refused: [], said: "Coach built: I added nearby copies.", outcome: "answered" },
      challenge: { challenge: { id: "c", title: "Spike" }, fixed: false, better: [], worse: [], said: "Coach kind words: try one change.", outcome: "answered" },
      teachback: { shown: ["a"], missing: ["b"], said: "Coach marked: you said 1 of 3 points.", outcome: "answered" },
    };
    if (body.mode === "challenge") await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reply[body.mode]) });
  });
}

async function press(page: Page, name: string) {
  const b = page.getByRole("button", { name, exact: true });
  await b.focus();
  await page.keyboard.press("Enter");
}

async function type(page: Page, label: string, text: string) {
  await page.getByLabel(label, { exact: true }).focus();
  await page.keyboard.type(text);
}

test.describe("cloud studio", () => {
  test.beforeEach(async ({ page }) => {
    asked.length = 0;
    await page.goto("/v2/cloud/studio");
    await page.evaluate(() => localStorage.clear());
  });

  test("a mission, the coach, a challenge and teach back, keyboard only", async ({ page }) => {
    await mockCoach(page);
    await page.reload();
    const errors = pageErrors(page);
    const said = page.locator("main > p[role=status]");
    await expect(page.getByRole("heading", { level: 1, name: "Cloud studio" })).toBeVisible();

    await press(page, library.title);
    await expect(said).toContainText("Your plan is missing");
    await expect(said).toContainText(library.title);

    await press(page, "Why is this here?");
    await expect(said).toHaveText("Coach says this part answers every visitor.");

    await press(page, "Give me a hint");
    await expect(said).toHaveText("Coach hint 1. Think about distance.");
    await expect(page.getByText("Hint 1 of 3 used.")).toBeVisible();
    expect(asked.find((a) => a.mode === "ask" && a.rung)?.rung).toBe(1);

    await type(page, "Say a change", "add nearby copies");
    await press(page, "Do it");
    await expect(said).toContainText("Coach built: I added nearby copies.");
    await expect(said).toContainText("Your plan is whole again.");

    await press(page, "Give me a challenge");
    await expect(page.getByText(/^Now: /)).toBeVisible();
    await press(page, "Check my fix");
    await expect(said).toContainText("Nothing has changed yet.");
    await expect(said).toContainText("Coach kind words: try one change.");

    await type(page, "Explain it in your own words", "It keeps copies close to students.");
    await press(page, "Check my explanation");
    await expect(said).toHaveText("Coach marked: you said 1 of 3 points.");

    // Mental map: a path from memory, checked by code with no connection.
    await press(page, "Give me a path to walk");
    await expect(said).toContainText("Without hearing your plan");
    await type(page, "The path, part by part", "flying carpet");
    await press(page, "Check my path");
    await expect(said).toContainText('I did not find "flying carpet"');

    // Architect and builder: an order is listed for the builder and the build is checked against it.
    await type(page, "Order", "add SQS called Line after Library door");
    await press(page, "Add order");
    await expect(page.getByRole("list", { name: "Orders for the builder" }).getByRole("listitem")).toHaveCount(1);
    await press(page, "Check the build");
    await expect(said).toContainText("Missing");

    // Braille card: read aloud and downloaded as BRF.
    await press(page, "Read the card");
    await expect(said).toContainText(library.title);
    const download = page.waitForEvent("download");
    await press(page, "Download BRF");
    expect((await download).suggestedFilename()).toMatch(/\.brf$/);

    expect(await axeProblems(page)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await tooWide(page)).toEqual([]);

    await page.reload();
    await expect(page.getByText(`Now building: ${library.title}.`)).toBeVisible();
    await expect(page.getByText(`${library.title}. Your plan is whole.`)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Point first: the mission's point first, then Say more for the rest", async ({ page }) => {
    await page.route("**/api/cloud-coach", (r) => r.abort());
    await page.reload();
    const said = page.locator("main > p[role=status]");
    // The setting is the first control on the page, before the missions.
    const fast = page.getByRole("checkbox", { name: "Point first" });
    const firstMission = page.getByRole("button", { name: library.title, exact: true });
    expect((await fast.boundingBox())!.y).toBeLessThan((await firstMission.boundingBox())!.y);
    await fast.focus();
    await page.keyboard.press("Space");
    await expect(fast).toBeChecked();

    await press(page, library.title);
    await expect(said).toContainText("Press Say more for the rest.");
    await expect(said).not.toContainText("Your plan is missing");
    await press(page, "Say more");
    await expect(said).toContainText("Your plan is missing");
    await expect(said).not.toContainText("Press Say more");

    await press(page, "What is my plan?");
    await expect(said).toContainText("Press Say more for the rest.");
    await press(page, "Say more");
    await expect(said).not.toContainText("Press Say more");
    await expect(said).not.toHaveText("");

    expect(await axeProblems(page)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 800 });
    expect(await tooWide(page)).toEqual([]);
  });

  test("with no connection the mission, hints and fallbacks still work", async ({ page }) => {
    await page.route("**/api/cloud-coach", (r) => r.abort());
    await page.reload();
    const said = page.locator("main > p[role=status]");
    await press(page, library.title);
    await expect(said).toContainText("Your plan is missing");
    await press(page, "Give me a hint");
    await expect(said).toHaveText(`Hint 1 of 3. ${library.hints[0]}`);
    await press(page, "Why is this here?");
    await expect(said).toContainText("The coach needs a connection.");
    await type(page, "Say a change", "add a queue");
    await press(page, "Do it");
    await expect(said).toContainText("The coach needs a connection. Everything else here works without one.");
  });
});
