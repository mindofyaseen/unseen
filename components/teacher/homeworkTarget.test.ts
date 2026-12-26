import { presetById } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { buildTask, parsePoint, unreachable } from "./homeworkTarget";

const doc = presetById("preset-cubic")!.doc;

describe("homework targets", () => {
  it("reads a typed point", () => {
    expect(parsePoint("(2, -1)")).toEqual([2, -1]);
    expect(parsePoint("2 -1")).toEqual([2, -1]);
    expect(parsePoint("two")).toBeNull();
  });
  it("flags each unreachable point on its own row and keeps the rest", () => {
    const far: [number, number] = [doc.space.x.max + 5, 0];
    expect(unreachable(doc, far)).toMatch(/outside the diagram's x range/);
    const r = buildTask(doc, {
      kind: "mark_points",
      prompt: "",
      points: [[1, -2], far],
      values: {},
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.rows)).toEqual(["1"]);
  });
  it("builds a task for a valid draft", () => {
    const r = buildTask(doc, {
      kind: "mark_points",
      prompt: "",
      points: [
        [1, 2],
        [-1, 2],
      ],
      values: {},
    });
    expect(r.ok && r.task.kind).toBe("mark_points");
    const none = buildTask(doc, {
      kind: "move_landmark",
      prompt: "",
      points: [],
      values: {},
    });
    expect(none.ok).toBe(false);
  });
});
