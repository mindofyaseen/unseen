import { describe, expect, it } from "vitest";
import { assertTactileDoc, type Task } from "@unseen/tactile-schema";
import { fixtures, parabola } from "@unseen/tactile-schema/fixtures";
import {
  HOMEWORK_LIMITS,
  HomeworkSession,
  buildReplay,
  drawBackTask,
  gradeHomework,
  validateTask,
  type HomeworkAction,
} from "./homework";
import { keyToAction } from "./keymap";
import { presetById } from "./presets";
import { curveDoc, slider } from "./testdocs";
import { verifyTactileDoc } from "./verify";

const para = assertTactileDoc(parabola);
const circuit = assertTactileDoc(fixtures.parallelResistors);
const answer = (over: Partial<Parameters<typeof gradeHomework>[2]> = {}) => ({
  cursor: [0, 0] as [number, number],
  marks: [],
  params: {},
  edges: [],
  ...over,
});

describe("validateTask", () => {
  it("accepts good targets and explains bad ones", () => {
    expect(
      validateTask(para, {
        kind: "move_landmark",
        prompt: "Find the vertex",
        target: { at: [2, -1] },
      }),
    ).toBeNull();
    expect(
      validateTask(para, {
        kind: "set_params",
        prompt: "p",
        target: { values: { a: 99 } },
      }),
    ).toMatch(/between/);
    expect(
      validateTask(para, {
        kind: "set_params",
        prompt: "p",
        target: { values: { zz: 1 } },
      }),
    ).toMatch(/no parameter/);
    expect(
      validateTask(circuit, {
        kind: "connect",
        prompt: "p",
        target: { edges: [["nA", "nope"]] },
      }),
    ).toMatch(/two nodes/);
    expect(
      validateTask(para, {
        kind: "mark_points",
        prompt: "p",
        target: { points: [] },
      }),
    ).toMatch(/1 to 20/);
  });
});

describe("gradeHomework", () => {
  it("grades move_landmark by distance", () => {
    const task: Task = {
      kind: "move_landmark",
      prompt: "Find the vertex",
      target: { at: [2, -1] },
    };
    expect(
      gradeHomework(para, task, answer({ cursor: [2.05, -1] })).score,
    ).toBe(100);
    expect(gradeHomework(para, task, answer({ cursor: [5, 6] })).score).toBe(0);
  });

  it("grades mark_points with precision and recall", () => {
    const task: Task = {
      kind: "mark_points",
      prompt: "Mark both roots",
      target: {
        points: [
          [1, 0],
          [3, 0],
        ],
      },
    };
    expect(
      gradeHomework(
        para,
        task,
        answer({
          marks: [
            [1.02, 0],
            [2.98, 0.01],
          ],
        }),
      ).score,
    ).toBe(100);
    const half = gradeHomework(para, task, answer({ marks: [[1, 0]] }));
    expect(half.score).toBe(67);
    expect(half.items.some((i) => !i.ok && i.message.includes("3"))).toBe(true);
    expect(
      gradeHomework(
        para,
        task,
        answer({
          marks: [
            [1, 0],
            [3, 0],
            [0, 3],
          ],
        }),
      ).score,
    ).toBe(80);
  });

  it("grades set_params within one step", () => {
    const task: Task = {
      kind: "set_params",
      prompt: "Move the vertex to x = 1",
      target: { values: { b: -2 } },
    };
    expect(gradeHomework(para, task, answer({ params: { b: -2 } })).score).toBe(
      100,
    );
    expect(gradeHomework(para, task, answer({ params: { b: -4 } })).score).toBe(
      0,
    );
  });

  it("grades connect regardless of direction", () => {
    const task: Task = {
      kind: "connect",
      prompt: "Wire R1",
      target: { edges: [["nC", "nD"]] },
    };
    expect(
      gradeHomework(circuit, task, answer({ edges: [["nD", "nC"]] })).score,
    ).toBe(100);
    expect(
      gradeHomework(
        circuit,
        task,
        answer({
          edges: [
            ["nD", "nC"],
            ["nA", "nB"],
          ],
        }),
      ).score,
    ).toBe(67);
  });

  it("leaves free tasks to the teacher", () => {
    expect(
      gradeHomework(para, { kind: "free", prompt: "Describe it" }, answer()),
    ).toMatchObject({ graded: false, score: 100 });
  });
});

describe("HomeworkSession and replay", () => {
  it("keeps Describe neutral in a task that asks for a feature, and full in a free one", () => {
    const doc = para;
    const summary = doc.narration!.summary;
    const said = (task: Task) => {
      const s = new HomeworkSession(doc, task, { now: () => 0 });
      const out: string[] = [];
      s.explorer.on("speech", ({ text }) => out.push(text));
      s.command({ type: "describe" });
      return out.at(-1) ?? "";
    };
    const marked = said({
      kind: "mark_points",
      prompt: "Mark both roots",
      target: {
        points: [
          [1, 0],
          [3, 0],
        ],
      },
    });
    expect(marked).toContain(doc.meta.title);
    expect(marked).not.toContain(summary);
    expect(said({ kind: "free", prompt: "Explore" })).toContain(summary);
  });

  it("undoes an unfinished connection first, then the newest answers in order", () => {
    const task: Task = {
      kind: "connect",
      prompt: "Connect the top junctions",
      target: { edges: [["nC", "nE"]] },
    };
    const s = new HomeworkSession(circuit, task, { now: () => 0 });
    const messages: string[] = [];
    s.on("message", ({ text }) => messages.push(text));
    s.command({ type: "moveTo", x: 4, y: 4 });
    s.connect();
    s.command({ type: "moveTo", x: 8, y: 4 });
    s.connect(); // connected nC to nE
    s.mark();
    s.connect(); // selects nE, waiting for a second end
    s.undo(); // lets go of the waiting end only
    expect(messages.at(-1)).toContain("Cancelled the connection");
    expect(s.answer().marks).toHaveLength(1);
    expect(s.answer().edges).toHaveLength(1);
    s.undo(); // the mark
    expect(s.answer().marks).toHaveLength(0);
    expect(s.answer().edges).toHaveLength(1);
    s.undo(); // the connection
    expect(s.answer().edges).toHaveLength(0);
    s.undo();
    expect(messages.at(-1)).toBe("Nothing to undo.");
    const out = s.submit();
    expect(buildReplay(circuit, task, out.actions).at(-1)).toMatchObject({
      marks: [],
      edges: [],
    });
    s.dispose();
  });

  it("records marks, undo and connections, and replays them", () => {
    let clock = 0;
    const task: Task = {
      kind: "connect",
      prompt: "Connect the top junctions",
      target: { edges: [["nC", "nE"]] },
    };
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
    expect(out.actions.map((a) => a.type)).toEqual([
      "command",
      "select",
      "command",
      "connect",
      "mark",
      "undo",
      "submit",
    ]);

    const steps = buildReplay(circuit, task, out.actions);
    expect(steps).toHaveLength(out.actions.length);
    expect(steps.at(-1)!.edges).toEqual([["nC", "nE"]]);
    expect(steps[4]!.marks).toHaveLength(1);
    expect(steps[5]!.marks).toHaveLength(0);
    s.dispose();
  });

  it("does not announce landmarks during graded tasks", () => {
    const s = new HomeworkSession(para, {
      kind: "move_landmark",
      prompt: "Find the vertex",
      target: { at: [2, -1] },
    });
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
    expect(
      validateTask(tree, {
        kind: "connect",
        prompt: "Rebuild the tree",
        target: { edges: [["n1", "n2"]] },
      }),
    ).toBeNull();
  });
});

describe("drawBackTask", () => {
  it("strips connections, hides answers and grades a full rebuild as 100", () => {
    const tree = presetById("preset-bst")!.doc;
    const { doc, task } = drawBackTask(tree);
    expect(doc.elements.some((e) => e.type === "edge")).toBe(false);
    expect(
      doc.landmarks.every((l) => !/child|Leaf|Root/.test(l.say ?? "")),
    ).toBe(true);
    expect(verifyTactileDoc(doc).summary.fail).toBe(0);
    expect(validateTask(doc, task)).toBeNull();
    const edges = (task.target as { edges: [string, string][] }).edges;
    expect(edges).toHaveLength(8);
    expect(gradeHomework(doc, task, answer({ edges })).score).toBe(100);
  });

  it("keeps the new id inside the limit of the schema", () => {
    const tree = { ...presetById("preset-bst")!.doc, id: "d".repeat(64) };
    const { doc } = drawBackTask(tree);
    expect(doc.id).toHaveLength(64);
    expect(doc.id).not.toBe(tree.id);
    expect(() => assertTactileDoc(doc)).not.toThrow();
  });
});

describe("grading on axes with different units", () => {
  // Minutes across, counts per second up.
  const decay = curveDoc("800 * 0.5^(x / 5)", { x: [0, 25], y: [0, 900] });

  it("does not let a tall axis hide an error on a narrow one", () => {
    const find: Task = {
      kind: "move_landmark",
      prompt: "Find 400",
      target: { at: [5, 400] },
    };
    expect(gradeHomework(decay, find, answer({ cursor: [5.2, 389] })).score).toBe(100);
    expect(gradeHomework(decay, find, answer({ cursor: [8, 264] })).score).toBeLessThan(50);
    const mark: Task = {
      kind: "mark_points",
      prompt: "Mark 400",
      target: { points: [[5, 400]] },
    };
    expect(gradeHomework(decay, mark, answer({ marks: [[8, 400]] })).score).toBe(0);
    expect(gradeHomework(decay, mark, answer({ marks: [[5.3, 384]] })).score).toBe(100);
  });
});

describe("matching marks to targets", () => {
  it("finds the best match, whatever the order of targets and marks", () => {
    const line = curveDoc("0", { x: [0, 10], y: [0, 10] });
    const task = (points: [number, number][]): Task => ({
      kind: "mark_points",
      prompt: "Mark both",
      target: { points, tolerance: 0.08 },
    });
    // The target at 3 is nearest to the mark at 2.2, which is the only one the target at 1.2 can have.
    const marks: [number, number][] = [
      [2.2, 5],
      [3.9, 5],
    ];
    expect(gradeHomework(line, task([[3, 5], [1.2, 5]]), answer({ marks })).score).toBe(100);
    expect(gradeHomework(line, task([[1.2, 5], [3, 5]]), answer({ marks: [...marks].reverse() })).score).toBe(100);
    // One mark never counts for two targets.
    expect(gradeHomework(line, task([[3, 5], [2, 5]]), answer({ marks: [[2.5, 5]] })).score).toBe(67);
  });
});

describe("the log a teacher replays", () => {
  const wire: Task = {
    kind: "connect",
    prompt: "Connect",
    target: { edges: [["nC", "nE"]] },
  };
  const at = (id: string) => {
    const n = circuit.elements.find((e) => e.id === id);
    if (n?.type !== "node") throw new Error(id);
    return { type: "moveTo" as const, x: n.at[0], y: n.at[1] };
  };
  const session = (task: Task = wire, doc = circuit) => {
    let clock = 0;
    const s = new HomeworkSession(doc, task, { now: () => clock });
    return { s, wait: (ms: number) => (clock += ms) };
  };

  it("shows a cleared choice, and never a connection the student did not make", () => {
    const { s } = session();
    s.command(at("nA"));
    s.connect(); // chooses nA
    s.connect(); // and lets it go
    s.command(at("nC"));
    s.connect();
    s.command(at("nE"));
    s.connect();
    // Joining the same two again changes nothing, also in the replay.
    s.connect();
    s.command(at("nC"));
    s.connect();
    const out = s.submit();
    const steps = buildReplay(circuit, wire, out.actions);
    expect(steps.at(-1)!.edges).toEqual([["nC", "nE"]]);
    expect(steps.map((x) => x.text)).toContain("Selection cleared.");
    expect(steps.flatMap((x) => x.edges).every((e) => e.join() === "nC,nE")).toBe(true);
  });

  it("replays a log from before cleared choices were kept", () => {
    const old: HomeworkAction[] = [
      { t: 1, type: "select", node: "nA" },
      { t: 2, type: "select", node: "nC" },
      { t: 3, type: "connect", from: "nC", to: "nE" },
    ];
    expect(buildReplay(circuit, wire, old).at(-1)!.edges).toEqual([["nC", "nE"]]);
  });

  it("keeps a long drag as a few moves and ends where the drag ended", () => {
    const task: Task = { kind: "free", prompt: "Explore" };
    const { s, wait } = session(task, para);
    for (let i = 0; i <= 600; i++) {
      s.command({ type: "moveTo", x: -2 + i / 100 });
      wait(16);
    }
    const out = s.submit();
    expect(out.actions.length).toBeLessThan(60);
    expect(buildReplay(para, task, out.actions).at(-1)!.cursor).toEqual(out.answer.cursor);
    s.dispose();
  });

  it("keeps a held arrow key as a few moves, and every single press", () => {
    const task: Task = { kind: "free", prompt: "Explore" };
    const { s, wait } = session(task, para);
    for (let i = 0; i < 5; i++) {
      s.command({ type: "move", dx: 1 });
      wait(400);
    }
    for (let i = 0; i < 300; i++) {
      s.command({ type: "move", dx: i < 60 ? 1 : -1, scale: "fine" });
      wait(30);
    }
    const out = s.submit();
    expect(out.actions.length).toBeLessThan(60);
    const steps = buildReplay(para, task, out.actions);
    expect(steps.slice(0, 5).map((x) => [x.t, x.text])).toEqual([0, 400, 800, 1200, 1600].map((at) => [at, "Moved right"]));
    expect(steps.at(-1)!.cursor).toEqual(out.answer.cursor);
    s.dispose();
  });

  it("never grows past what the server takes, and still keeps every answer", () => {
    const task: Task = { kind: "free", prompt: "Explore" };
    const { s, wait } = session(task, para);
    for (let i = 0; i < HOMEWORK_LIMITS.actions + 500; i++) {
      s.command({ type: "move", dx: i % 2 ? 1 : -1 });
      wait(1000);
    }
    s.command({ type: "moveTo", x: 2 });
    s.mark();
    const out = s.submit();
    expect(out.actions.length).toBeLessThanOrEqual(HOMEWORK_LIMITS.actions);
    expect(out.actions.slice(-2).map((a) => a.type)).toEqual(["mark", "submit"]);
    expect(buildReplay(para, task, out.actions).at(-1)!.marks).toEqual([[2, -1]]);
    s.dispose();
  });

  it("stops at the number of marks and connections the server takes", () => {
    const { s } = session({ kind: "mark_points", prompt: "p", target: { points: [[1, 0]] } }, para);
    const said: string[] = [];
    s.on("message", ({ text }) => said.push(text));
    for (let i = 0; i < HOMEWORK_LIMITS.marks + 3; i++) s.mark();
    expect(s.answer().marks).toHaveLength(HOMEWORK_LIMITS.marks);
    expect(said.at(-1)).toBe("That is the most marks an answer can hold. Press U to undo one.");
    s.dispose();
  });

  it("joins the steps of one slider, not of two", () => {
    const doc = curveDoc("a*x + b", { params: [slider("a", 1), slider("b", 0)] });
    const { s, wait } = session({ kind: "free", prompt: "Explore" }, doc);
    for (let i = 1; i <= 10; i++) {
      s.command({ type: "setParam", id: "a", value: 1 + i / 10 });
      wait(16);
    }
    s.command({ type: "setParam", id: "b", value: 3 });
    const { actions } = s.submit();
    expect(actions.map((a) => (a.type === "command" ? a.command : a.type))).toEqual([{ type: "setParam", id: "a", value: 2 }, { type: "setParam", id: "b", value: 3 }, "submit"]);
    s.dispose();
  });

  it("replays from the values the student opened the diagram with", () => {
    const doc = curveDoc("a*x", { params: [slider("a", 1)] });
    const task: Task = { kind: "free", prompt: "Explore" };
    const s = new HomeworkSession(doc, task, { now: () => 0, params: { a: 4 } });
    s.command({ type: "moveTo", x: 2 });
    expect(buildReplay(doc, task, s.submit().actions).at(-1)!.cursor).toEqual([2, 8]);
    s.dispose();
  });

  it("can always be handed in, also from where the curve is undefined", () => {
    const { s } = session({ kind: "free", prompt: "Explore" }, curveDoc("1/x"));
    const said: string[] = [];
    s.on("message", ({ text }) => said.push(text));
    s.command({ type: "moveTo", x: 0 });
    s.mark();
    expect(said.at(-1)).toBe("Nothing to mark: the curve is undefined here.");
    const { answer: out, actions } = s.submit();
    expect(JSON.parse(JSON.stringify(out))).toEqual({ cursor: [0, 10], marks: [], params: {}, edges: [] });
    expect(JSON.stringify(actions)).not.toContain("null");
    s.dispose();
  });

  it("passes the slider values a student set on to the replay", () => {
    const doc = curveDoc("a*x", { params: [slider("a", 1)] });
    const task: Task = { kind: "set_params", prompt: "p", target: { values: { a: 3 } } };
    const { s } = session(task, doc);
    s.command({ type: "setParam", id: "a", value: 3 });
    s.command({ type: "moveTo", x: 2 });
    expect(buildReplay(doc, task, s.submit().actions).at(-1)!.cursor).toEqual([2, 6]);
    s.dispose();
  });
});

describe("a student's copy of a task, with no target", () => {
  it("grades nothing and does not throw, so the answer is still sent", async () => {
    const { gradeHomework } = await import("./homework");
    const { presetById } = await import("./presets");
    const doc = presetById("fixture-parabola")!.doc;
    const answer = { cursor: [0, 0] as [number, number], marks: [[1, 0]] as [number, number][], params: {}, edges: [] as [string, string][] };
    for (const kind of ["move_landmark", "mark_points", "set_params", "connect"] as const) {
      const out = gradeHomework(doc, { kind, prompt: "Do it." }, answer);
      expect(out, kind).toMatchObject({ graded: false, items: [] });
    }
  });
});
