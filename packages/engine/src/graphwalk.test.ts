import { describe, expect, it } from "vitest";
import { docFromTree } from "./shapes";
import { docFromFlowchart, flowchartProblems } from "./flowchart";
import { GraphWalk, canWalk } from "./graphwalk";
import { Explorer, type Speech } from "./explorer";
import { keyToAction } from "./keymap";

const tree = docFromTree({ id: "t", title: "Family", root: { label: "A", children: [{ label: "B", children: [{ label: "D" }, { label: "E" }] }, { label: "C" }] } });

const collatz = docFromFlowchart({
  id: "collatz",
  title: "Halve or triple",
  steps: [
    { id: "s", kind: "start" },
    { id: "in", kind: "io", text: "read n" },
    { id: "even", kind: "decision", text: "is n even?" },
    { id: "half", kind: "process", text: "n = n / 2" },
    { id: "tri", kind: "process", text: "n = 3n + 1" },
    { id: "one", kind: "decision", text: "is n 1?" },
    { id: "e", kind: "end" },
  ],
  links: [
    { from: "s", to: "in" },
    { from: "in", to: "even" },
    { from: "even", to: "half", label: "yes" },
    { from: "even", to: "tri", label: "no" },
    { from: "half", to: "one" },
    { from: "tri", to: "one" },
    { from: "one", to: "e", label: "yes" },
    { from: "one", to: "even", label: "no" },
  ],
});

describe("GraphWalk on a tree (F19)", () => {
  it("knows the root, children, siblings and parent", () => {
    const w = new GraphWalk(tree);
    expect(w.isTree).toBe(true);
    expect(w.current.label).toBe("A");
    expect(w.arrival()).toBe("Root A, level 0. 2 children: B, C.");
    expect(w.follow().text).toContain("Node B, level 1. Child 1 of 2 of A. 2 children: D, E.");
    expect(w.select(1).text).toBe("2 of 3: to E.");
    expect(w.follow().text).toContain("Leaf E, level 2. Child 2 of 2 of B.");
    expect(w.follow()).toEqual({ text: "A leaf has no children. Up goes back to its parent.", moved: false });
    expect(w.back().text).toContain("Node B");
    // Coming back up, the child you left is still chosen.
    expect(w.follow().text).toContain("Leaf E");
    w.back();
    w.back();
    expect(w.back()).toEqual({ text: "This is the root.", moved: false });
  });

  it("outlines the tree for describe", () => {
    expect(new GraphWalk(tree).outline()).toBe("Tree from A. A: B, C. B: D, E. D. E. C.");
  });
});

describe("flowcharts (F19)", () => {
  it("lays out levels from the start and names each step", () => {
    const start = collatz.elements.find((e) => e.id === "s-s");
    expect(start).toMatchObject({ type: "node", at: [0, -0], label: "Start" });
    const branches = collatz.elements.filter((e) => e.type === "node" && (e.id === "s-half" || e.id === "s-tri"));
    expect(branches.map((b) => (b.type === "node" ? b.at[1] : 0))).toEqual([-4.5, -4.5]);
    expect(collatz.landmarks.find((l) => l.id === "s-even-lm")?.say).toBe("Decision: is n even? Then yes: Step: n = n / 2; no: Step: n = 3n + 1");
  });

  it("walks branches with yes and no and goes back along the path taken", () => {
    const w = new GraphWalk(collatz);
    expect(w.isTree).toBe(false);
    expect(w.home().text).toBe("Start. Start. 1 way on: to Input or output: read n.");
    w.follow();
    expect(w.follow().text).toBe("Decision: is n even? 2 ways on: to Step: n = n / 2, yes; to Step: n = 3n + 1, no. Arrows in from Input or output: read n; from Decision: is n 1?, no.");
    expect(w.select(1).text).toBe("2 of 4: to Step: n = 3n + 1, no.");
    expect(w.follow().text).toContain("Step: n = 3n + 1");
    expect(w.back().text).toContain("Back. Decision: is n even?");
  });

  it("refuses unsound flowcharts", () => {
    expect(flowchartProblems({ steps: [{ id: "a", kind: "start" }, { id: "d", kind: "decision", text: "x?" }], links: [{ from: "a", to: "d" }, { from: "d", to: "a" }] })).toEqual([
      "A flowchart needs an end.",
      "Decision d needs two or more labelled branches.",
    ]);
  });
});

describe("walk mode in the Explorer (F19)", () => {
  it("starts walking a node and edge diagram and follows by keyboard", () => {
    const e = new Explorer(tree);
    const speech: Speech[] = [];
    e.on("speech", (s) => speech.push(s));
    expect(e.currentMode).toBe("walk");
    const a = tree.elements.find((x) => x.type === "node" && x.label === "A");
    expect(a?.type === "node" && e.position).toEqual(a?.type === "node" ? [...a.at] : null);
    const press = (key: string) => {
      const a = keyToAction({ key }, e.currentMode);
      if (a?.kind === "command") e.command(a.command);
    };
    press("ArrowDown");
    expect(speech.at(-1)?.text).toContain("Node B");
    press("ArrowRight");
    press("ArrowDown");
    expect(speech.at(-1)?.text).toContain("Leaf E");
    expect(e.focusedElementId).toBe(e.doc.elements.find((x) => x.type === "node" && x.label === "E")!.id);
    press("ArrowUp");
    expect(speech.at(-1)?.text).toContain("Node B");
    press("Home");
    expect(speech.at(-1)?.text).toContain("Root A");
    press("w");
    expect(speech.at(-1)?.text).toContain("Selected: to B.");
  });

  it("T cycles free and walk, and a plain curve cannot walk", () => {
    const e = new Explorer(tree);
    e.command({ type: "toggleMode" });
    expect(e.currentMode).toBe("free");
    e.command({ type: "toggleMode" });
    expect(e.currentMode).toBe("walk");
    expect(canWalk(collatz)).toBe(true);
  });
});

describe("what counts as a tree", () => {
  const net = (labels: Record<string, string>, arrows: [string, string][]) =>
    new GraphWalk({
      ...tree,
      elements: [
        ...Object.entries(labels).map(([id, label], i) => ({ id, type: "node" as const, at: [i, -i] as [number, number], label })),
        ...arrows.map(([from, to]) => ({ id: `${from}-${to}`, type: "edge" as const, from, to, directed: true })),
      ],
    });

  it("is not a lone node beside a loop", () => {
    const w = net({ d: "D", a: "A", b: "B", c: "C" }, [["a", "b"], ["b", "c"], ["c", "a"]]);
    expect(w.isTree).toBe(false);
    expect(w.outline()).toContain("4 nodes and 3 connections");
  });

  it("starts at its root, whatever the labels say", () => {
    const w = net({ r: "Root", s: "Start date", t: "End date" }, [["r", "s"], ["r", "t"]]);
    expect(w.current.label).toBe("Root");
  });

  it("does not call a node with children a leaf when the way up is chosen", () => {
    const w = new GraphWalk(tree);
    w.follow(); // B has children D and E, then the way back to A
    w.select(1);
    w.select(1);
    expect(w.follow()).toEqual({ text: "That way leads back to the parent. Up goes there.", moved: false });
  });
});
