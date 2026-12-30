import { expect, test } from "@playwright/test";
import { axeProblems, pageErrors } from "./helpers";

/** The "Start in five minutes" guide on the teacher page, signed out (no account needed). */
test.describe("teacher quick start, signed out", () => {
  test("the guide shows, passes axe and leads to sign in", async ({ page }) => {
    const errors = pageErrors(page);
    await page.goto("/teacher");
    const guide = page.getByRole("region", { name: "Start in five minutes" });
    await expect(guide).toBeVisible();
    await expect(guide.getByRole("status").first()).toHaveText(
      "0 of 1 done. Next: Sign in.",
    );
    expect(await axeProblems(page)).toEqual([]);

    await guide.getByRole("button", { name: "Sign in" }).click();
    // The sign-in heading, or the page heading where sign-in is not set up on this copy.
    await expect
      .poll(() =>
        page.evaluate(
          () => document.activeElement?.id || document.activeElement?.tagName,
        ),
      )
      .toMatch(/^(account-h|profile-h|H1)$/);
    expect(errors).toEqual([]);
  });

  test("hiding the guide is kept after a reload", async ({ page }) => {
    await page.goto("/teacher");
    const guide = page.getByRole("region", { name: "Start in five minutes" });
    await expect(guide).toBeVisible();
    await guide.getByRole("button", { name: "Hide the guide" }).click();
    const show = page.getByRole("button", { name: "Show the guide" });
    await expect(show).toBeFocused();
    await page.reload();
    await expect(show).toBeVisible();
    await expect(guide).toHaveCount(0);

    await show.click();
    await expect(guide).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Start in five minutes" }),
    ).toBeFocused();
    await page.reload();
    await expect(guide).toBeVisible();
  });
});
