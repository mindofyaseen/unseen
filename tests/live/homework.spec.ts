import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { deleteTeacher, signUpTeacher } from "./account";

/**
 * The signed-in teacher pages on a real backend (Phase 10 exit): homework handed in by a student and
 * seen by the teacher, a study class with a timed test, and "Your data" as one file. The account and
 * everything it holds is deleted at the end, also when a step fails.
 */
test.skip(!process.env.UNSEEN_LIVE_URL, "set UNSEEN_LIVE_URL to a preview URL");

test("homework, a study class test and Your data with a real teacher", async ({ page, browser }) => {
  const email = await signUpTeacher(page);
  try {
    const lesson = (await (await page.request.get("/api/curriculum/g9-math-quadratic-graphs")).json()) as {
      doc: unknown;
      practice: { id: string; task: unknown }[];
    };

    // Homework: made by the teacher, done and handed in by a student, seen by the teacher.
    const hw = await page.request.post("/api/assignments", { data: { title: "Live roots", doc: lesson.doc, task: lesson.practice[0]!.task } });
    expect(hw.status()).toBe(201);
    const { code } = (await hw.json()) as { code: string };
    const student = await (await browser.newContext()).newPage();
    await student.goto(`/homework?code=${code}`);
    await student.getByRole("button", { name: "Open homework" }).click();
    await student.getByRole("button", { name: "Start", exact: true }).click();
    await student.getByRole("button", { name: "Mark this point (M)" }).click();
    await student.getByLabel("Your name").fill("Sara");
    await student.getByRole("button", { name: "Submit" }).click();
    await expect(student.getByText("Handed in").first()).toBeVisible();

    await page.goto("/teacher?section=homework");
    await page.getByRole("button", { name: /^Show submissions/ }).first().click();
    await expect(page.getByText("Sara").first()).toBeVisible();

    // A study class with a timed test: the student joins, starts and hands in.
    const sc = await page.request.post("/api/study-classes", { data: { title: "Live study class" } });
    expect(sc.status()).toBe(201);
    const { code: classCode } = (await sc.json()) as { code: string };
    const made = await page.request.post(`/api/study-classes/${classCode}/tests`, {
      data: { title: "Live quadratics check", practiceIds: lesson.practice.map((p) => p.id), minutes: 5 },
    });
    expect(made.status()).toBe(201);
    await student.goto("/learn/class");
    await student.getByLabel("Class code").fill(classCode);
    await student.getByLabel("First name").fill("Sara");
    await student.getByRole("button", { name: "Join the class" }).click();
    await student.getByRole("link", { name: /Live quadratics check/ }).click();
    await student.getByRole("button", { name: "Start test" }).click();
    await expect(student.getByText("left, ends at")).toBeVisible();
    await student.getByRole("button", { name: "Hand in", exact: true }).click();
    await student.getByRole("button", { name: "Yes, hand in now" }).click();
    await expect(student.locator("#result-h")).toBeFocused();
    await student.context().close();

    // Your data: one file with what the account holds.
    await page.goto("/teacher?section=account");
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download my data" }).click()]);
    const data = await readFile((await file.path())!, "utf8");
    expect(data).toContain("Live roots");
    expect(data).toContain("Live study class");
  } finally {
    await deleteTeacher(page, email);
  }
});
