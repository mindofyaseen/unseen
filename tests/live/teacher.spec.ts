import { expect, test } from "@playwright/test";

/**
 * A real teacher on a deployed environment: sign up, save a profile, open a live class, point at a
 * key point with the 2.0 laser pointer, and a student in another browser hears it. The account is
 * deleted at the end, also when a step fails.
 */
test.skip(!process.env.UNSEEN_LIVE_URL, "set UNSEEN_LIVE_URL to a preview URL");

test("a signed-in teacher opens a class and a joined student hears the pointer", async ({ page, browser }) => {
  const email = `live-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const password = `Pw-${crypto.randomUUID()}`;
  await page.goto("/teacher");
  await page.getByRole("button", { name: "Create account", exact: true }).first().click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Your name").fill("Live Test");
  await page.locator("form[aria-labelledby=account-h] button[type=submit]").click();
  try {
    await expect(page.getByRole("heading", { name: "Teacher profile" })).toBeVisible();
    await page.getByLabel("Your name").fill("Live Test");
    await page.getByRole("button", { name: "Save profile" }).click();
    // The first save opens the teacher pages.
    await expect(page.getByRole("heading", { name: "My library", level: 2 })).toBeVisible();

    const doc = (await (await page.request.get("/api/curriculum/g9-math-quadratic-graphs")).json()).doc;
    const made = await page.request.post("/api/classrooms", { data: { title: "Live test class", doc } });
    expect(made.status()).toBe(201);
    const { code } = (await made.json()) as { code: string };
    expect(code).toMatch(/^\d{6}$/);

    const student = await (await browser.newContext()).newPage();
    await student.goto(`/join?code=${code}`);
    await student.getByLabel("Your name").fill("Sara");
    await student.getByRole("button", { name: "Join class" }).click();
    await expect(student.getByRole("heading", { level: 1 })).toHaveText("Live test class");

    await page.goto("/v2/class");
    await page.getByLabel("Class code").fill(code);
    await page.getByRole("button", { name: "Show join code" }).click();
    await expect(page.getByRole("img", { name: `QR code to join class ${code}` })).toBeVisible();
    await page.getByRole("button", { name: /^Point at the / }).first().click();
    await expect(page.locator("main p[role=status]")).toContainText("Students heard it");
    await expect(student.locator("[aria-live=assertive]", { hasText: "Teacher points at" })).toHaveCount(1);
    await student.context().close();
  } finally {
    const gone = await page.request.delete("/api/me", { data: { confirm: "delete my account" } });
    expect(gone.ok(), `account ${email} was not deleted`).toBe(true);
  }
});
