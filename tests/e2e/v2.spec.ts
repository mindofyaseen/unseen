import { expect, test } from "@playwright/test";
import { axeProblems, pageErrors, tooWide } from "./helpers";

/** Unseen 2.0 standalone pages (item 5.5): axe, width and a keyboard only journey. */
test.describe("Unseen 2.0 pages", () => {
  for (const path of ["/v2/lab", "/v2/lab?molecule=chem-water", "/v2/chemistry", "/v2/tlx", "/v2/kit", "/v2/costs", "/v2/syllabus", "/v2/tour", "/v2/check", "/v2/class", "/v2/offline", "/v2/reader", "/v2/scratchpad", "/v2/cloud", "/v2/lights-out", "/v2/cloud/track", "/v2/tour-maker", "/demo", "/v2/desk", "/v2/cloud/studio"]) {
    test(`${path} passes axe and fits a phone`, async ({ page }) => {
      const errors = pageErrors(page);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await axeProblems(page)).toEqual([]);
      await page.setViewportSize({ width: 320, height: 640 });
      expect(await tooWide(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test("the lab works by keyboard alone and says every step", async ({ page }) => {
    await page.goto("/v2/lab?preset=fixture-parabola");
    const field = page.getByRole("application");
    await field.focus();
    await page.keyboard.press("ArrowRight");
    const said = page.locator("#v2-assertive");
    await expect(said).toContainText(/Layer 1/);
    await page.keyboard.press("L");
    await expect(said).toContainText(/layer 2/i);
    await page.keyboard.press("2");
    await expect(said).toContainText(/Layer 2: shape, axes and key points/);
    // L walks the key points; at the vertex the lab also says what a vertex is.
    for (let i = 0; i < 3; i++) await page.keyboard.press("l");
    await expect(said).toContainText("Vertex at 2, minus 1");
    await expect(page.locator("main [aria-live=polite]", { hasText: "lowest point" })).toContainText("This is the lowest point of the curve.");
    await page.keyboard.press("x");
    await expect(said).toContainText(/at /);
    await page.keyboard.press("b");
    await expect(page.getByRole("heading", { name: "Braille line" })).toBeVisible();
    await field.focus();
    await page.keyboard.press("e");
    await expect(page.getByRole("heading", { name: "Export" })).toBeFocused();
    await page.getByRole("button", { name: /3D print/ }).click();
    await expect(page.locator("main p[role=status]").filter({ hasText: /Watertight/ })).toBeVisible();
  });

  test("the chemistry builder checks bonds", async ({ page }) => {
    await page.goto("/v2/chemistry");
    await expect(page.getByLabel("Bonds")).toHaveAccessibleDescription(/1=2 double/);
    await page.getByLabel("Atoms").fill("C H H");
    await page.getByLabel("Bonds").fill("1-2 1-3");
    await page.getByRole("button", { name: "Check and build" }).click();
    await expect(page.locator("main p[role=status]")).toContainText(/carbon/i);
    await page.getByLabel("Atoms").fill("O H H");
    await page.getByRole("button", { name: "Check and build" }).click();
    await expect(page.locator("main p[role=status]")).toContainText(/H2O/);
  });
});

test.describe("classroom laser pointer (1.10)", () => {
  test("a student who follows by polling hears each new point once, and not one from before joining", async ({ page }) => {
    const doc = (await (await page.request.get("/api/curriculum/g9-math-quadratic-graphs")).json()).doc;
    let pointer = { at: [1, 1], seq: 3 };
    const snapshot = () => ({ code: "123456", title: "Year 10 maths", doc, params: {}, version: 1, open: true, message: null, pointer });
    await page.route("**/api/classrooms/123456/join", (r) => r.fulfill({ json: { snapshot: snapshot(), events: null } }));
    await page.route("**/api/classrooms/123456", (r) => r.fulfill({ json: { snapshot: snapshot() } }));
    await page.goto("/join?code=123456");
    await page.getByLabel("Your name").fill("Sara");
    await page.getByRole("button", { name: "Join class" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Year 10 maths");
    const heard = (text: string) => page.locator("[aria-live=assertive]", { hasText: text });
    await page.waitForTimeout(2500);
    await expect(heard("Teacher points")).toHaveCount(0);
    pointer = { at: [2, -1], seq: 4 };
    await expect(heard("Teacher points at x 2, y minus 1")).toHaveCount(1, { timeout: 6000 });
  });

  test("no QR code for a class that is not open", async ({ page }) => {
    await page.route("**/api/classrooms/654321", (r) => r.fulfill({ status: 404, json: { error: "not_found" } }));
    await page.goto("/v2/class");
    await page.getByLabel("Class code").fill("654321");
    await page.getByRole("button", { name: "Show join code" }).click();
    await expect(page.locator("main p[role=status]")).toContainText("No open class has the code 654321");
    await expect(page.getByRole("img", { name: /QR code/ })).toHaveCount(0);
  });

  test("the teacher sees a QR code and points at a key point", async ({ page }) => {
    const doc = (await (await page.request.get("/api/curriculum/g9-math-quadratic-graphs")).json()).doc;
    const sent: unknown[] = [];
    await page.route("**/api/classrooms/123456", (r) => r.fulfill({ json: { snapshot: { code: "123456", title: "Year 10 maths", doc, params: {}, version: 1, open: true, message: null } } }));
    await page.route("**/api/classrooms/123456/point", (r) => {
      sent.push(r.request().postDataJSON());
      return r.fulfill({ json: { version: 1, seq: 1 } });
    });
    await page.goto("/v2/class");
    // A screen reader on the field hears what to type, not only its name (persona simulator).
    await expect(page.getByLabel("Class code")).toHaveAccessibleDescription(/Open a live class on the Teacher page first/);
    await page.getByLabel("Class code").fill("123456");
    await page.getByRole("button", { name: "Show join code" }).click();
    await expect(page.getByRole("img", { name: "QR code to join class 123456" })).toBeVisible();
    await expect(page.locator("main p[role=status]")).toContainText("Class 123456 is open");
    const first = page.getByRole("button", { name: /^Point at the / }).first();
    await first.click();
    await expect(page.locator("main p[role=status]")).toContainText("Students heard it");
    expect(sent).toHaveLength(1);
    expect(await axeProblems(page)).toEqual([]);
  });
});

test("every tour of a level is saved in one step, and a second run finds them saved", async ({ page }) => {
  let narrated = 0;
  await page.route("**/api/tours", (r) => {
    narrated++;
    return r.fulfill({ json: { steps: [{ text: "This is the first step.", at: null, audioUrl: "/fake-audio/1.mp3" }, { text: "Then the second.", at: [0, 0], audioUrl: "/fake-audio/2.mp3" }] } });
  });
  await page.route("**/fake-audio/*", (r) => r.fulfill({ body: Buffer.alloc(2000, 1), headers: { "content-type": "audio/mpeg" } }));
  await page.goto("/v2/offline");
  const level = page.getByLabel("Level");
  await level.selectOption({ index: 0 });
  const lessons = Number((await page.getByText(/^\d+ lessons\./).textContent())!.match(/\d+/)![0]);
  await page.getByRole("button", { name: /^Save every tour of / }).click();
  const status = page.locator("main p[role=status]");
  await expect(status).toContainText(`Saved ${lessons} tours`, { timeout: 60_000 });
  expect(narrated).toBe(lessons);
  await page.getByRole("button", { name: /^Save every tour of / }).click();
  await expect(status).toContainText(`${lessons} tours were saved already`, { timeout: 60_000 });
  expect(narrated).toBe(lessons);
});

test("a key pressed before anything has focus reaches the diagram, and help is short first", async ({ page }) => {
  await page.goto("/v2/lab?preset=fixture-parabola");
  await expect(page.getByRole("application")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("application")).toBeFocused();
  const heard = (text: string | RegExp) => page.locator("[aria-live]", { hasText: text });
  await expect(heard(/Layer 1/)).not.toHaveCount(0);
  // The arrows carry the tone; when they rest the position is said.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(heard(/^At (minus )?[0-9]/)).not.toHaveCount(0, { timeout: 3000 });
  await page.keyboard.press("h");
  await expect(heard("Press H again for every key")).not.toHaveCount(0);
  await page.keyboard.press("h");
  await expect(heard("Home / End")).not.toHaveCount(0);
});
