import { describe, expect, it } from "vitest";
import { assertTactileDoc, type Task } from "@unseen/tactile-schema";
import { fixtures, parabola } from "@unseen/tactile-schema/fixtures";
import { HomeworkSession, buildReplay, gradeHomework, validateTask } from "./homework";
import { keyToAction } from "./keymap";
import { presetById } from "./presets";

const para = assertTactileDoc(parabola);
const circuit = assertTactileDoc(fixtures.parallelResistors);
const answer = (over: Partial<Parameters<typeof gradeHomework>[2]> = {}) => ({ cursor: [0, 0] as [number, number], marks: [], params: {}, edges: [], ...over });

describe("validateTask", () => {
  it("accepts good targets and explains bad ones", () => {
    expect(validateTask(para, { kind: "move_landmark", prompt: "Find the vertex", target: { at: [2, -1] } })).toBeNull();
    expect(validateTask(para, { kind: "set_params", prompt: "p", target: { values: { a: 99 } } })).toMatch(/between/);
    expect(validateTask(para, { kind: "set_params", prompt: "p", target: { values: { zz: 1 } } })).toMatch(/no parameter/);
    expect(validateTask(circuit, { kind: "connect", prompt: "p", target: { edges: [["nA", "nope"]] } })).toMatch(/two nodes/);
    expect(validateTask(para, { kind: "mark_points", prompt: "p", target: { points: [] } })).toMatch(/1 to 20/);
  });
});

describe("gradeHomework", () => {
  it("grades move_landmark by distance", () => {
    const task: Task = { kind: "move_landmark", prompt: "Find the vertex", target: { at: [2, -1] } };
    expect(gradeHomework(para, task, answer({ cursor: [2.05, -1] })).score).toBe(100);
    expect(gradeHomework(para, task, answer({ cursor: [5, 6] })).score).toBe(0);
  });

  it("grades mark_points with precision and recall", () => {
    const task: Task = { kind: "mark_points", prompt: "Mark both roots", target: { points: [[1, 0], [3, 0]] } };
    expect(gradeHomework(para, task, answer({ marks: [[1.02, 0], [2.98, 0.01]] })).score).toBe(100);
    const half = gradeHomework(para, task, answer({ marks: [[1, 0]] }));
    expect(half.score).toBe(67);
    expect(half.items.some((i) => !i.ok && i.message.includes("3"))).toBe(true);
    expect(gradeHomework(para, task, answer({ marks: [[1, 0], [3, 0], [0, 3]] })).score).toBe(80);
  });

  it("grades set_params within one step", () => {
    const task: Task = { kind: "set_params", prompt: "Move the vertex to x = 1", target: { values: { b: -2 } } };
    expect(gradeHomework(para, task, answer({ params: { b: -2 } })).score).toBe(100);
    expect(gradeHomework(para, task, answer({ params: { b: -4 } })).score).toBe(0);
  });

  it("grades connect regardless of direction", () => {
    const task: Task = { kind: "connect", prompt: "Wire R1", target: { edges: [["nC", "nD"]] } };
    expect(gradeHomework(circuit, task, answer({ edges: [["nD", "nC"]] })).score).toBe(100);
    expect(gradeHomework(circuit, task, answer({ edges: [["nD", "nC"], ["nA", "nB"]] })).score).toBe(67);
  });

  it("leaves free tasks to the teacher", () => {
    expect(gradeHomework(para, { kind: "free", prompt: "Describe it" }, answer())).toMatchObject({ graded: false, score: 100 });
  });
});

describe("HomeworkSession and replay", () => {
  it("records marks, undo and connections, and replays them", () => {
    let clock = 0;
    const task: Task = { kind: "connect", prompt: "Connect the top junctions", target: { edges: [["nC", "nE"]] } };
    const s = new HomeworkSession(circuit, task, { now: () => (clock += 100) });
    const messages: string[] = [];
    s.on("message", ({ text }) => messages.push(text));
    s.command({ type: "moveTo", x: 4, y: 4 });
    s.connect();
    s.command({ type: "moveTo", x: 8, y: 4 });
    s.connect();
    s.mark();
    s.undo(); // removes the mark, keeps the connection
    const out = s.submit();
    expect(out.answer.edges).toEqual([["nC", "nE"]]);
    expect(out.answer.marks).toEqual([]);
    expect(out.grade.score).toBe(100);
    expect(messages.join(" ")).toContain("Connected top middle to top right");
    expect(out.actions.map((a) => a.type)).toEqual(["command", "select", "command", "connect", "mark", "undo", "submit"]);

    const steps = buildReplay(circuit, task, out.actions);
    expect(steps).toHaveLength(out.actions.length);
    expect(steps.at(-1)!.edges).toEqual([["nC", "nE"]]);
    expect(steps[4]!.marks).toHaveLength(1);
    expect(steps[5]!.marks).toHaveLength(0);
    s.dispose();
  });

  it("does not announce landmarks during graded tasks", () => {
    const s = new HomeworkSession(para, { kind: "move_landmark", prompt: "Find the vertex", target: { at: [2, -1] } });
    const spoken: string[] = [];
    s.explorer.on("speech", ({ text }) => spoken.push(text));
    s.command({ type: "nextLandmark" });
    expect(spoken.join(" ")).not.toMatch(/vertex/i);
    s.dispose();
  });

  it("works on a tree preset with keyboard actions", () => {
    expect(keyToAction({ key: "m" }, "free")).toEqual({ kind: "mark" });
    expect(keyToAction({ key: "c", ctrlKey: true }, "free")).toBeNull();
    expect(keyToAction({ key: "Backspace" }, "free")).toEqual({ kind: "undo" });
    const tree = presetById("preset-bst")!.doc;
    expect(validateTask(tree, { kind: "connect", prompt: "Rebuild the tree", target: { edges: [["n1", "n2"]] } })).toBeNull();
  });
});

describe("drawBackTask", () => {
  it("strips connections, hides answers and grades a full rebuild as 100", async () => {
    const { drawBackTask } = await import("./homework");
    const { verifyTactileDoc } = await import("./verify");
    const tree = presetById("preset-bst")!.doc;
    const { doc, task } = drawBackTask(tree);
    expect(doc.elements.some((e) => e.type === "edge")).toBe(false);
    expect(doc.landmarks.every((l) => !/child|Leaf|Root/.test(l.say ?? ""))).toBe(true);
    expect(verifyTactileDoc(doc).summary.fail).toBe(0);
    expect(validateTask(doc, task)).toBeNull();
    const edges = (task.target as { edges: [string, string][] }).edges;
    expect(edges).toHaveLength(8);
    expect(gradeHomework(doc, task, answer({ edges })).score).toBe(100);
  });
});
