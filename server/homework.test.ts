import { beforeEach, describe, expect, it, vi } from "vitest";
import { presetById } from "@unseen/engine";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const { createAssignment, deleteSubmissions, readAssignment, submitHomework } = await import("./homework");

const { doc } = presetById("fixture-parabola")!;
const task = { kind: "mark_points" as const, prompt: "Mark the lowest point.", target: { points: [[2, -1]] } };
const row = (extra: object = {}) => ({ id: "a1", title: "T", doc, task, open: true, due_at: null, ...extra });
const answer = { cursor: [2, -1] as [number, number], marks: [[2, -1]] as [number, number][], params: {}, edges: [] };
const input = { studentName: "Sara", answer, actions: [], durationMs: 1200.6 };
const missing = { status: 404, code: "not_found" };

beforeEach(() => void query.mockReset());

describe("homework", () => {
  it("refuses a task that cannot be graded and says why, before it stores anything", async () => {
    await expect(createAssignment("u1", { title: "T", doc, task: { kind: "move_landmark", prompt: "Go" } })).rejects.toMatchObject({
      status: 400,
      code: "invalid_task",
      detail: { body: { message: "The target point is missing." } },
    });
    await expect(createAssignment("u1", { title: "T", doc: {}, task })).rejects.toMatchObject({ code: "invalid_doc" });
    expect(query).not.toHaveBeenCalled();
  });

  it("issues another code when one is taken", async () => {
    query.mockRejectedValueOnce(Object.assign(new Error("duplicate"), { code: "23505" })).mockResolvedValue({ rows: [{ id: "a1" }] });
    const made = await createAssignment("u1", { title: "T", doc, task });
    expect(made).toEqual({ id: "a1", code: expect.stringMatching(/^[A-HJ-NP-Z2-9]{6}$/) });
    expect(query.mock.calls[1]![1][1]).toBe(made.code);
    expect(query.mock.calls[0]![1][1]).not.toBe(made.code);
  });

  it("never shows a student the answer key, the owner or the row's id", async () => {
    query.mockResolvedValue({ rows: [row()] });
    const seen = await readAssignment("ABC234");
    expect(seen).toEqual({ title: "T", doc, task: { kind: "mark_points", prompt: task.prompt }, open: true, dueAt: null });
    query.mockResolvedValue({ rows: [] });
    await expect(readAssignment("ABC234")).rejects.toMatchObject(missing);
  });

  it("grades on the server and keeps the answer with its moves", async () => {
    query.mockResolvedValue({ rows: [row()] });
    const grade = await submitHomework("ABC234", input);
    expect(grade.score).toBe(100);
    const [sql, values] = query.mock.calls[1]!;
    expect(sql).toContain("insert into public.submissions");
    expect(values.slice(0, 2)).toEqual(["a1", "Sara"]);
    expect(values[4]).toBe(100);
    expect(values[6]).toBe(1201);
  });

  it("takes no answer after the end or the due date", async () => {
    for (const extra of [{ open: false }, { due_at: new Date(Date.now() - 1000) }]) {
      query.mockReset().mockResolvedValue({ rows: [row(extra)] });
      await expect(submitHomework("ABC234", input)).rejects.toMatchObject({ status: 409, code: "closed" });
      expect(query).toHaveBeenCalledOnce();
    }
  });

  it("deletes only on the teacher's own homework", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    await expect(deleteSubmissions("u2", "ABC234", { studentName: "Sara" })).rejects.toMatchObject(missing);
    query.mockResolvedValueOnce({ rows: [{ id: "a1" }] }).mockResolvedValueOnce({ rowCount: 2 });
    expect(await deleteSubmissions("u1", "ABC234", { studentName: " sara " })).toBe(2);
    expect(query.mock.calls[1]![1]).toEqual(["ABC234", "u1"]);
    expect(query.mock.calls[2]![1]).toEqual(["a1", " sara "]);
  });
});
