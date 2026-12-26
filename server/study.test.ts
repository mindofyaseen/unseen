import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOPICS } from "@unseen/curriculum";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const { classMastery, createStudyClass, joinStudyClass, requireStudent, studentOf, submitPractice } = await import("./study");
const { LIMITS } = await import("./guard");

const topic = TOPICS[0]!;
const practice = topic.practice[0]!;
const answer = { cursor: [0, 0] as [number, number], marks: [], params: {}, edges: [] };
const visit = (token?: string) => new Request("https://x/", token ? { headers: { "x-student-token": token } } : undefined);

beforeEach(() => void query.mockReset());

describe("study classes", () => {
  it("answers with the code it stored", async () => {
    query.mockResolvedValue({ rows: [] });
    const code = await createStudyClass("u1", "Physics");
    expect(query.mock.calls[0]![1]).toEqual(["u1", code, "Physics"]);
  });

  it("gives a student a token and stores only its hash", async () => {
    query.mockResolvedValueOnce({ rows: [{ id: "c1", title: "Physics", open: true, students: 3 }] }).mockResolvedValueOnce({ rows: [{ id: "s1" }] });
    const joined = await joinStudyClass("ABC234", "Sara");
    expect(joined).toMatchObject({ studentId: "s1", classTitle: "Physics", token: expect.stringMatching(/^[\w-]{43}$/) });
    expect(JSON.stringify(query.mock.calls)).not.toContain(joined.token);
  });

  it.each([
    [undefined, 404, "not_found"],
    [{ open: false, students: 0 }, 403, "class_closed"],
    [{ open: true, students: 200 }, 409, "class_full"],
  ])("lets nobody into %o", async (row, status, code) => {
    query.mockResolvedValue({ rows: row ? [row] : [] });
    await expect(joinStudyClass("ABC234", "Sara")).rejects.toMatchObject({ status, code });
    expect(query).toHaveBeenCalledOnce();
  });

  it("knows a student by the token, asks nothing for a malformed one and writes the visit once an hour at most", async () => {
    expect(await studentOf(visit())).toBeNull();
    expect(await studentOf(visit("short"))).toBeNull();
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValue({ rows: [{ id: "s1", first_name: "Sara", title: "Physics" }] });
    expect(await requireStudent(visit("a".repeat(43)), LIMITS.studyRead)).toEqual({ id: "s1", firstName: "Sara", classTitle: "Physics" });
    expect(query.mock.calls[0]![0]).toContain("last_seen_at < now() - interval '1 hour'");
    query.mockResolvedValue({ rows: [] });
    await expect(requireStudent(visit("b".repeat(43)), LIMITS.studyRead)).rejects.toMatchObject({ status: 404, code: "not_found" });
  });

  it("puts each result with its own student", async () => {
    const of = (student_id: string, best: number) => ({ student_id, topic_id: topic.id, practice_id: practice.id, best_score: best, best_unaided: best, attempts: 1, hints: 0 });
    const student = (id: string) => ({ id, first_name: id, created_at: new Date(0), last_seen_at: new Date(0) });
    query
      .mockResolvedValueOnce({ rows: [{ id: "c1", title: "Physics", open: true, created_at: new Date(0) }] })
      .mockResolvedValueOnce({ rows: [student("a"), student("b"), student("c")] })
      .mockResolvedValueOnce({ rows: [of("a", 90), of("b", 40)] });
    const view = (await classMastery("u1", "ABC234"))!;
    expect(view.students.map((s) => s.topics[0]?.practice[practice.id]?.best)).toEqual([90, 40, undefined]);
    expect(view.topics).toHaveLength(1);
  });
});

describe("practice", () => {
  it("is graded without a database when the student is in no class", async () => {
    const r = await submitPractice({ topicId: topic.id, practiceId: practice.id, answer, hintsUsed: 0, studentId: null });
    expect(r).toMatchObject({ grade: { score: expect.any(Number) }, saved: null });
    expect(query).not.toHaveBeenCalled();
    expect(await submitPractice({ topicId: topic.id, practiceId: "nope", answer, hintsUsed: 0, studentId: null })).toBeNull();
  });

  it("counts an attempt with a hint, but not toward mastery", async () => {
    query.mockResolvedValue({ rows: [{ best_score: 0, best_unaided: 0, attempts: 1, hints: 2 }] });
    await submitPractice({ topicId: topic.id, practiceId: practice.id, answer, hintsUsed: 2, studentId: "s1" });
    const [, , , , unaided, hints] = query.mock.calls[0]![1];
    expect([unaided, hints]).toEqual([0, 2]);
  });
});
