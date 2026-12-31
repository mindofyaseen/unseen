import { expect, request, test } from "@playwright/test";
import { missionById } from "@/core/v2/cloud/coach";

/**
 * Load check for the Cloud studio coach (review 2026-12-31 F16): a class of 30 students ask the coach
 * at the same moment. Every request must be answered (200, no 429 and no 5xx), and the p95 and the
 * share of answers that fell back are printed, so a baseline can be kept. About 30 model calls, well
 * under the daily cap. Runs only with UNSEEN_LOAD=1, on preview.
 */
test.skip(!process.env.UNSEEN_LIVE_URL || !process.env.UNSEEN_LOAD, "set UNSEEN_LIVE_URL and UNSEEN_LOAD=1");

const STUDENTS = 30;
const QUESTIONS = ["Why is the cache here?", "What does the queue do?", "Why keep files in storage?"];

const p = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;

test("30 students ask the coach at once", async ({ baseURL }) => {
  test.setTimeout(180_000);
  const graph = missionById("audio-library")!.plan;
  const students = await Promise.all(Array.from({ length: STUDENTS }, () => request.newContext({ baseURL })));
  const times: number[] = [];
  const statuses = new Map<number, number>();
  const outcomes = new Map<string, number>();
  try {
    await Promise.all(
      students.map(async (s, i) => {
        const t = Date.now();
        const r = await s.post("/api/cloud-coach", { data: { mode: "ask", graph, question: QUESTIONS[i % QUESTIONS.length] } });
        times.push(Date.now() - t);
        statuses.set(r.status(), (statuses.get(r.status()) ?? 0) + 1);
        if (r.ok()) {
          const { outcome } = (await r.json()) as { outcome: string };
          outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1);
        }
      }),
    );
  } finally {
    await Promise.all(students.map((s) => s.dispose()));
  }
  console.log(JSON.stringify({ statuses: Object.fromEntries(statuses), outcomes: Object.fromEntries(outcomes), p50: p(times, 0.5), p95: p(times, 0.95), max: Math.max(...times) }));
  expect(statuses.get(200)).toBe(STUDENTS);
});
