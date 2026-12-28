import { expect, type Page } from "@playwright/test";

/** Sign up a new teacher with a profile on the live site. Returns the email, for messages. */
export async function signUpTeacher(page: Page): Promise<string> {
  const email = `live-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/teacher");
  await page.getByRole("button", { name: "Create account", exact: true }).first().click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(`Pw-${crypto.randomUUID()}`);
  await page.getByLabel("Your name").fill("Live Test");
  await page.locator("form[aria-labelledby=account-h] button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "Teacher profile" })).toBeVisible();
  await page.getByLabel("Your name").fill("Live Test");
  await page.getByRole("button", { name: "Save profile" }).click();
  // The first save opens the teacher pages.
  await expect(page.getByRole("heading", { name: "My library", level: 2 })).toBeVisible();
  return email;
}

/** Delete the signed-in teacher's account and everything it holds. */
export async function deleteTeacher(page: Page, email: string): Promise<void> {
  const gone = await page.request.delete("/api/me", { data: { confirm: "delete my account" } });
  expect(gone.ok(), `account ${email} was not deleted`).toBe(true);
}
