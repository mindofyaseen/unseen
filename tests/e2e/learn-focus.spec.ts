import { expect, test } from "@playwright/test";

// The persona simulator found that a filter change sent focus back to the top of /learn.
test("a lesson filter keeps focus where the student is", async ({ page }) => {
  await page.goto("/learn");
  const level = page.getByRole("combobox", { name: "Level" });
  await level.focus();
  await level.selectOption({ label: "Grade 9 and 10 (O level)" });
  await expect(page).toHaveURL(/level=/);
  await expect(level).toBeFocused();
  const subject = page.getByRole("combobox", { name: "Subject" });
  await subject.focus();
  await subject.selectOption({ label: "Computer science" });
  await expect(page).toHaveURL(/subject=/);
  await expect(subject).toBeFocused();
  await expect(page.getByRole("link", { name: "Start: Flowcharts: steps and decisions" })).toBeVisible();
});
