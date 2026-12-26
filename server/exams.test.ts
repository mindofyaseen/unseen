import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOPICS } from "@unseen/curriculum";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const { answerTest, createTest, finishTest, startTest, testResults } = await import("./exams");

const ids = TOPICS.slice(0, 2).map((t) => t.practice[0]!.id);
const answer = { cursor: [0, 0] as [number, number], marks: [], params: {}, edges: [] };
const minutes = (n: number) => new Date(Date.now() + n * 60_000);
const row = (extra: object = {}) => ({ id: "t1", title: "Test", practice_ids: ids, minutes: 10, extra_pct: 50, open: true, created_at: new Date(0), started_at: minutes(-1), deadline: minutes(14), finished_at: null, ...extra });
const found = (r?: object) => query.mockResolvedValueOnce({ rows: r ? [r] : [] });

beforeEach(() => void query.mockReset());

describe("tests", () => {
  it("are made only from known tasks, in the teacher's own class", async () => {
    await expect(createTest("u1", "ABC234", { title: "T", practiceIds: ["nope"], minutes: 10, extraPct: 0 })).rejects.toMatchObject({ status: 400, code: "unknown_practice" });
    expect(query).not.toHaveBeenCalled();
    found();
    await expect(createTest("u1", "ABC234", { title: "T", practiceIds: ids, minutes: 10, extraPct: 0 })).rejects.toMatchObject({ status: 404 });
    found({ id: "t1" });
    expect(await createTest("u1", "ABC234", { title: "T", practiceIds: ids, minutes: 10, extraPct: 0 })).toBe("t1");
  });

  it("start once: a closed test cannot be started, a started one goes on", async () => {
    found();
    await expect(startTest("s1", "t1")).rejects.toMatchObject({ status: 404, code: "not_found" });
    found(row({ started_at: null, deadline: null, open: false }));
    await expect(startTest("s1", "t1")).rejects.toMatchObject({ status: 403, code: "test_closed" });
    found(row({ open: false }));
    query.mockResolvedValueOnce({ rows: [{ practice_id: ids[1] }] });
    const r = await startTest("s1", "t1");
    expect(r.test.status).toBe("in_progress");
    expect(r.items.map((i) => i.answered)).toEqual([false, true]);
    expect(r).not.toHaveProperty("ok");
  });

  it("take an answer only while the test runs, and never tell the score", async () => {
    found();
    await expect(answerTest("s1", "t1", ids[0]!, answer)).rejects.toMatchObject({ status: 404, code: "not_started" });
    found(row({ finished_at: new Date() }));
    await expect(answerTest("s1", "t1", ids[0]!, answer)).rejects.toMatchObject({ status: 409, code: "finished" });
    found(row({ deadline: minutes(-5) }));
    await expect(answerTest("s1", "t1", ids[0]!, answer)).rejects.toMatchObject({ status: 409, code: "time_up" });
    found(row());
    await expect(answerTest("s1", "t1", TOPICS[5]!.practice[0]!.id, answer)).rejects.toMatchObject({ status: 400, code: "not_in_test" });
    found(row());
    query.mockResolvedValueOnce({ rows: [{ n: 1 }] });
    expect(await answerTest("s1", "t1", ids[0]!, answer)).toEqual({ answered: 1, of: 2, say: "Answer saved. 1 of 2 answered." });
  });

  it("hand in once and then only read the result", async () => {
    found(row());
    query.mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rows: [{ practice_id: ids[0], score: 80 }] });
    const first = await finishTest("s1", "t1");
    expect(first).toMatchObject({ summary: { answered: 1, of: 2, score: 40 }, scores: { [ids[0]!]: 80 } });
    query.mockReset();
    found(row({ finished_at: new Date() }));
    query.mockResolvedValueOnce({ rows: [{ practice_id: ids[0], score: 80 }] });
    expect(await finishTest("s1", "t1")).toEqual(first);
    expect(query.mock.calls.some(([sql]) => /^update/.test(sql))).toBe(false);
  });

  it("show each student's own scores", async () => {
    const attempt = (id: string) => ({ student_id: id, first_name: id, started_at: new Date(0), deadline: new Date(0), finished_at: new Date(0) });
    found(row());
    query.mockResolvedValueOnce({ rows: [attempt("a"), attempt("b")] }).mockResolvedValueOnce({ rows: [{ student_id: "b", practice_id: ids[0], score: 60 }] });
    const view = (await testResults("u1", "ABC234", "t1"))!;
    expect(view.students.map((s) => s.scores)).toEqual([{}, { [ids[0]!]: 60 }]);
  });
});
