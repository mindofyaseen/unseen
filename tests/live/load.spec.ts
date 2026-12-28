import { expect, request, test } from "@playwright/test";
import { deleteTeacher, signUpTeacher } from "./account";

/**
 * Load check for one live class (WA-11): 30 students on one school network join, then each reads the
 * class every 2 seconds for a minute while the teacher points every 5 seconds. Every request must
 * succeed (no 429 for a class that fits the limits) and the p95 of the reads must stay under the
 * 1500 ms target. Runs only with UNSEEN_LOAD=1, on preview, and deletes its account at the end.
 */
test.skip(!process.env.UNSEEN_LIVE_URL || !process.env.UNSEEN_LOAD, "set UNSEEN_LIVE_URL and UNSEEN_LOAD=1");

const STUDENTS = 30;
const SECONDS = 60;

const p = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;

test("30 students follow one live class for a minute", async ({ page, baseURL }) => {
  test.setTimeout(300_000);
  const email = await signUpTeacher(page);
  try {
    const doc = (await (await page.request.get("/api/curriculum/g9-math-quadratic-graphs")).json()).doc;
    const made = await page.request.post("/api/classrooms", { data: { title: "Load test class", doc } });
    expect(made.status()).toBe(201);
    const { code } = (await made.json()) as { code: string };

    const statuses = new Map<number, number>();
    const count = (s: number) => statuses.set(s, (statuses.get(s) ?? 0) + 1);
    const reads: number[] = [];
    const joins: number[] = [];
    const students = await Promise.all(Array.from({ length: STUDENTS }, () => request.newContext({ baseURL })));
    await Promise.all(
      students.map(async (s, i) => {
        const t = Date.now();
        const r = await s.post(`/api/classrooms/${code}/join`, { data: { name: `Student ${i + 1}` } });
        joins.push(Date.now() - t);
        count(r.status());
      }),
    );

    const end = Date.now() + SECONDS * 1000;
    let points = 0;
    const teacher = (async () => {
      while (Date.now() < end) {
        const r = await page.request.post(`/api/classrooms/${code}/point`, { data: { at: [points % 4, 1] } });
        count(r.status());
        points++;
        await new Promise((ok) => setTimeout(ok, 5000));
      }
    })();
    await Promise.all(
      students.map(async (s, i) => {
        await new Promise((ok) => setTimeout(ok, (i * 2000) / STUDENTS));
        while (Date.now() < end) {
          const t = Date.now();
          const r = await s.get(`/api/classrooms/${code}`);
          reads.push(Date.now() - t);
          count(r.status());
          await new Promise((ok) => setTimeout(ok, 2000));
        }
      }),
    );
    await teacher;
    await Promise.all(students.map((s) => s.dispose()));

    const summary = {
      students: STUDENTS,
      seconds: SECONDS,
      requests: [...statuses.values()].reduce((a, b) => a + b, 0),
      statuses: Object.fromEntries(statuses),
      points,
      joinP95Ms: p(joins, 0.95),
      readP50Ms: p(reads, 0.5),
      readP95Ms: p(reads, 0.95),
      readMaxMs: Math.max(...reads),
    };
    console.log("LOAD", JSON.stringify(summary));
    expect([...statuses.keys()].filter((s) => s >= 400), JSON.stringify(summary)).toEqual([]);
    expect(summary.readP95Ms).toBeLessThan(1500);
  } finally {
    await deleteTeacher(page, email);
  }
});
