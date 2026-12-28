import { expect, test } from "@playwright/test";
import { answer, hasBackend, shown } from "./helpers";

const membership = { token: "tok", studentId: "s1", firstName: "Sara", classTitle: "Year 10 maths", code: "ABC234" };
const testRow = { id: "t1", title: "Quadratics check", practiceIds: ["g9-math-quadratic-graphs-p1", "g9-math-quadratic-graphs-p2"], minutes: 10, extraPct: 50, totalMinutes: 15, status: "ready", deadline: null, msLeft: null };
const items = [
  { topicId: "g9-math-quadratic-graphs", practiceId: "g9-math-quadratic-graphs-p1", title: "Quadratic graphs", prompt: "Mark both roots of the parabola.", answered: false },
  { topicId: "g9-math-quadratic-graphs", practiceId: "g9-math-quadratic-graphs-p2", title: "Quadratic graphs", prompt: "Find the vertex.", answered: false },
];

test("a test: a lost hand-in reply is checked before another try, and Handed in only after the server", async ({ page }) => {
  await page.addInitScript((m) => localStorage.setItem("unseen.studyClass.v1", JSON.stringify(m)), membership);
  let status = "ready";
  let finishes = 0;
  await page.route("**/api/study/tests", (r) => r.fulfill({ json: { tests: [{ ...testRow, status }] } }));
  await page.route("**/api/study/tests/t1", async (r) => {
    const body = JSON.parse(r.request().postData() ?? "{}") as { op: string };
    if (body.op === "start") {
      status = "in_progress";
      return r.fulfill({ json: { test: { ...testRow, status, msLeft: 900000 }, items } });
    }
    finishes++;
    if (finishes === 1) {
      status = "done";
      return r.fulfill({ status: 503, json: { error: "unavailable" } });
    }
    return r.fulfill({ json: { summary: { answered: 0, of: 2, score: 0, say: "Handed in. 0 of 2 answered." }, scores: {} } });
  });
  await page.goto("/learn/class/test/t1");
  await page.getByRole("button", { name: "Start test" }).click();
  await expect(page.getByText("left, ends at")).toBeVisible();
  await page.getByRole("button", { name: "Hand in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Keep working" })).toBeFocused();
  await page.getByRole("button", { name: "Yes, hand in now" }).click();
  await expect(page.locator("#result-h")).toBeFocused();
  expect(finishes).toBe(2);
});

test("homework: closed explains itself; a missing name is refused with the work kept; then graded", async ({ page }) => {
  const doc = await (await page.request.get("/api/curriculum/g9-math-quadratic-graphs")).json();
  await answer(page, "**/api/assignments/CDE234", { title: "Old homework", doc: doc.doc, task: { kind: "mark_points", prompt: "Mark both roots." }, open: false, dueAt: null });
  // As the real server sends it: the task without its target, which only the server knows.
  const studentTask = { kind: doc.practice[0].task.kind, prompt: doc.practice[0].task.prompt };
  await answer(page, "**/api/assignments/ABC234", { title: "Roots", doc: doc.doc, task: studentTask, open: true, dueAt: "2027-01-09T12:00:00Z" });
  await answer(page, "**/api/assignments/ABC234/submit", { grade: { score: 50, graded: true, summary: "Score 50 out of 100.", items: [{ ok: true, message: "Found 1, 0." }, { ok: false, message: "Missed 3, 0." }] } });
  await page.goto("/homework?code=CDE234");
  await page.getByRole("button", { name: "Open homework" }).click();
  await expect(page.getByText("This homework is closed.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);
  await page.getByRole("button", { name: "Open another homework" }).first().click();
  await page.getByLabel("Homework code").fill("ABC234");
  await page.getByRole("button", { name: "Open homework" }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Mark this point (M)" }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(shown(page, /Type your name first/)).toBeVisible();
  await page.getByLabel("Your name").fill("Sara");
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(shown(page, "Handed in")).toBeVisible();
  await expect(shown(page, "Not yet")).toBeVisible();
});

test("teacher: an answer is replayed with the student's own values, and Stop replay ends it at once", async ({ page }) => {
  test.skip(!(await hasBackend(page)), "this build has no backend address");
  const { doc } = await (await page.request.get("/api/curriculum/g9-math-linear-graphs")).json();
  const command = (t: number, command: object) => ({ t, type: "command", command });
  const actions = [command(0, { type: "setParam", id: "c", value: 4 }), command(2000, { type: "moveTo", x: 0 }), command(9000, { type: "moveTo", x: 1 }), { t: 9500, type: "submit" }];
  const tables: Record<string, object[]> = {
    teachers: [{ display_name: "Ms Khan", school: null }],
    assignments: [{ id: "a1", code: "ABC234", title: "Lines", open: true, doc, task: { kind: "free", prompt: "Explore the line." }, due_at: null }],
    submissions: [{ id: "s1", student_name: "Sara", score: 100, feedback: { score: 100, graded: false, summary: "To review.", items: [] }, actions, duration_ms: 9500, created_at: "2026-12-20T10:00:00Z" }],
  };
  const claims = Buffer.from(JSON.stringify({ sub: "t1", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  await answer(page, "**/fake-backend/auth/get-session", { user: { id: "t1", email: "teacher@example.test", name: "Ms Khan" }, session: { id: "x", userId: "t1" } });
  await answer(page, "**/fake-backend/auth/token", { token: `e30.${claims}.x` });
  await page.route(/\/fake-backend\/rest\//, (r) => r.fulfill({ json: tables[new URL(r.request().url()).pathname.split("/").pop()!] ?? [] }));

  await page.goto("/teacher?section=homework");
  await page.getByRole("button", { name: /^Show submissions/ }).click();
  await page.getByRole("button", { name: /^Review/ }).click();
  await page.getByText("The path, step by step (4)").click();
  // Sara had c at 4, so her line crosses the y axis at 4 and not at the lesson's 1.
  await expect(page.getByText("2.0 s: Moved right, at 0, 4")).toBeVisible();

  const replay = page.getByRole("button", { name: "Replay by sound" });
  const stop = page.getByRole("button", { name: "Stop replay" });
  await replay.click();
  await stop.click();
  await expect(replay).toBeFocused({ timeout: 500 });
  await replay.click();
  await expect(stop).toBeVisible();
  await expect(replay).toBeVisible();
});

test("live class: a lost connection is marked, and cleared when it is back", async ({ page }) => {
  const doc = (await (await page.request.get("/api/curriculum/g9-math-quadratic-graphs")).json()).doc;
  const snapshot = { code: "123456", title: "Year 10 maths", doc, params: {}, version: 1, open: true, message: "Welcome." };
  let fail = false;
  await answer(page, "**/api/classrooms/123456/join", { snapshot, events: null });
  await page.route("**/api/classrooms/123456", (r) => (fail ? r.fulfill({ status: 503, json: {} }) : r.fulfill({ json: { snapshot } })));
  await page.goto("/join?code=123456");
  await page.getByLabel("Your name").fill("Sara");
  await page.getByRole("button", { name: "Join class" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Year 10 maths");
  await expect(page.getByText("Following every 2 seconds")).toBeVisible();
  fail = true;
  await expect(page.getByText(/Possibly out of date/)).toBeVisible({ timeout: 6000 });
  fail = false;
  await expect(page.getByText(/Possibly out of date/)).toBeHidden({ timeout: 6000 });
});
