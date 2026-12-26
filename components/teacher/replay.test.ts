import { HomeworkSession, presets, type HomeworkAction } from "@unseen/engine";
import type { Task } from "@unseen/tactile-schema";
import { describe, expect, it } from "vitest";
import { playActions } from "./replay";

const task: Task = { kind: "free", prompt: "Explore" };

const notesOf = (session: HomeworkSession) => {
  const notes: number[] = [];
  session.explorer.on("tone", (t) => notes.push(t.active ? t.hz : 0));
  return notes;
};

describe("a student's work, played to the teacher", () => {
  it("is what the student heard: their values, their curve, their mode and their moves", async () => {
    for (const { doc } of presets()) {
      let clock = 0;
      const student = new HomeworkSession(doc, task, {
        now: () => (clock += 400),
      });
      const heard = notesOf(student);
      for (const p of doc.params)
        student.command({ type: "setParam", id: p.id, value: p.max });
      student.command({ type: "nextElement" });
      for (let i = 0; i < 5; i++)
        student.command({ type: "move", dx: 1, scale: "coarse" });
      student.command({ type: "setMode", mode: "free" });
      student.command({ type: "move", dy: 1, scale: "coarse" });

      const teacher = new HomeworkSession(doc, task);
      const told = notesOf(teacher);
      await playActions(
        teacher,
        student.submit().actions,
        () => true,
        async () => {},
      );
      expect(told, doc.id).toEqual(heard);
    }
  });

  it("keeps the student's rhythm, with long pauses shortened", async () => {
    const actions: HomeworkAction[] = [0, 400, 9000].map((t) => ({
      t,
      type: "command",
      command: { type: "move", dx: 1 },
    }));
    const waits: number[] = [];
    await playActions(
      new HomeworkSession(presets()[0]!.doc, task),
      actions,
      () => true,
      async (ms) => void waits.push(ms),
    );
    expect(waits).toEqual([60, 400, 1000]);
  });

  it("plays nothing more once it is stopped", async () => {
    const session = new HomeworkSession(presets()[0]!.doc, task);
    const notes = notesOf(session);
    const actions: HomeworkAction[] = [0, 1, 2, 3].map((t) => ({
      t,
      type: "command",
      command: { type: "move", dx: 1 },
    }));
    const end = await playActions(
      session,
      actions,
      () => notes.length < 2,
      async () => {},
    );
    expect(notes).toHaveLength(2);
    expect(end).toBe(false);
  });
});
