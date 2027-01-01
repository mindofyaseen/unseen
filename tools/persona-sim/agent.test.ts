import { describe, expect, it } from "vitest";
import { confusingAnnouncements, describeObservation, reportMarkdown, runTask, toSimAction, type Observation, type SimAction, type SimPage, type SimTask } from "./agent";
import { TASKS } from "./tasks";

const task: SimTask = { id: "t", persona: "p", start: "/x", goal: "find the vertex", check: { heard: "vertex" } };

/** A fake page: each action changes what is heard. */
function fakePage(script: Record<string, string>): SimPage & { done: SimAction[] } {
  let heard: string[] = ["Page ready."];
  const done: SimAction[] = [];
  return {
    done,
    async observe(): Promise<Observation> {
      const o = { url: "http://localhost/x", title: "Explore", tree: '- button "Start exploring"', heard };
      heard = [];
      return o;
    },
    async act(a) {
      done.push(a);
      if (a.kind === "activate" && a.name === "Missing") throw new Error("locator.click: Timeout 3000ms exceeded.\nmore");
      heard = [script[a.kind === "press" ? a.key : a.kind] ?? "Nothing happened."];
    },
  };
}

const scripted = (actions: unknown[]) => {
  let i = 0;
  return { next: async () => ({ raw: actions[i++], costMicros: 10 }) };
};

describe("Blind Persona Simulator (F20)", () => {
  it("only accepts whitelisted actions", () => {
    expect(toSimAction({ kind: "press", key: "ArrowRight" })).toEqual({ kind: "press", key: "ArrowRight" });
    expect(toSimAction({ kind: "press", key: "Control+w" })).toBeNull();
    expect(toSimAction({ kind: "activate", role: "textbox", name: "x" })).toBeNull();
    expect(toSimAction({ kind: "goto", url: "https://evil.example" })).toBeNull();
    expect(toSimAction({ kind: "fill", label: "Pages", text: "1-5" })).toEqual({ kind: "fill", label: "Pages", text: "1-5" });
    expect(toSimAction(null)).toBeNull();
  });

  it("reads two plain slips of the model: name for label, and no kind on an activation", () => {
    expect(toSimAction({ kind: "select", name: "Level", option: "Grade 9" })).toEqual({ kind: "select", label: "Level", option: "Grade 9" });
    expect(toSimAction({ kind: "fill", name: "Search topics", text: "flow" })).toEqual({ kind: "fill", label: "Search topics", text: "flow" });
    expect(toSimAction({ role: "radio", name: "French" })).toEqual({ kind: "activate", role: "radio", name: "French" });
    expect(toSimAction({ role: "textbox", name: "x" })).toBeNull();
    expect(toSimAction({ kind: "select", label: "French" })).toBeNull();
  });

  it("passes a task when the goal is heard and the model says done", async () => {
    const page = fakePage({ l: "Vertex at 0, minus 4" });
    const report = await runTask(task, page, scripted([{ kind: "press", key: "l" }, { kind: "done", answer: "0, -4" }]));
    expect(report.outcome).toBe("passed");
    expect(report.steps).toHaveLength(2);
    expect(report.costMicros).toBe(20);
  });

  it("fails when done is claimed without the check, and records refused and broken steps", async () => {
    const page = fakePage({});
    const report = await runTask(task, page, scripted([{ kind: "teleport" }, { kind: "activate", role: "button", name: "Missing" }, { kind: "done", answer: "?" }]));
    expect(report.outcome).toBe("failed");
    expect(report.steps[0]!.problem).toMatch(/whitelist/);
    expect(report.steps[1]!.problem).toBe("Could not do it: locator.click: Timeout 3000ms exceeded.");
    expect(reportMarkdown([report])).toContain("**Could not do it");
  });

  it("stops after the step limit", async () => {
    const report = await runTask(task, fakePage({}), { next: async () => ({ raw: { kind: "press", key: "Tab" }, costMicros: 0 }) }, 3);
    expect(report.outcome).toBe("out_of_steps");
    expect(report.steps).toHaveLength(3);
  });

  it("flags confusing announcements and trims long pages", () => {
    expect(confusingAnnouncements(["a", "a", "a", "x".repeat(401)])).toHaveLength(2);
    const text = describeObservation({ url: "http://h/learn", title: "Learn", tree: "x".repeat(7000), heard: [] }, 1);
    expect(text).toContain("(the rest of the page is cut)");
    expect(text).toContain("You just heard: nothing");
  });

  it("gives every task a check", () => {
    for (const t of TASKS) expect(Object.keys(t.check).length).toBeGreaterThan(0);
  });
});

describe("simulator notes (F20)", () => {
  it("notices the same action four times with nothing announced", async () => {
    const quiet: SimPage = { observe: async () => ({ url: "http://h/x", title: "X", tree: "", heard: [] }), act: async () => {} };
    const report = await runTask(task, quiet, { next: async () => ({ raw: { kind: "press", key: "ArrowRight" }, costMicros: 0 }) }, 5);
    expect(report.steps[3]!.problem).toBe("The same action four times with nothing new announced.");
  });
  it("checks answers with a regular expression", async () => {
    const t = TASKS.find((x) => x.id === "explore-vertex")!;
    const page = fakePage({});
    expect((await runTask(t, page, scripted([{ kind: "done", answer: "The vertex is at (2, -1)." }]))).outcome).toBe("passed");
    expect((await runTask(t, fakePage({}), scripted([{ kind: "done", answer: "2, minus 1" }]))).outcome).toBe("passed");
    expect((await runTask(t, fakePage({}), scripted([{ kind: "done", answer: "3, 1" }]))).outcome).toBe("failed");
  });
});

describe("studio tool checks (Phase 34)", () => {
  const page = (heard: string[], tree = "") => {
    let h = heard;
    return { observe: async () => { const o = { url: "http://h/v2/cloud/studio", title: "Cloud studio", tree, heard: h }; h = []; return o; }, act: async () => {} } as SimPage;
  };
  const run = (id: string, heard: string[], answer: string, tree = "") => runTask(TASKS.find((t) => t.id === id)!, page(heard, tree), scripted([{ kind: "done", answer }]));

  it("mental map wants a verdict that starts with Yes", async () => {
    const yes = "Yes. Student, then Library door, then Library worker, then Lesson list. 3 links, all real.";
    expect((await run("studio-mental-map", [yes], "Yes, 3 links")).outcome).toBe("passed");
    expect((await run("studio-mental-map", [`You found the missing part. Your plan is whole again. ${yes}`], "yes")).outcome).toBe("passed");
    expect((await run("studio-mental-map", ["The Student is not linked to the Lesson list. Yes. all real"], "yes")).outcome).toBe("failed");
  });

  it("architect wants exactly one order in the list", async () => {
    const one = '- heading "Orders for the builder" [level=3]\n- list "Orders for the builder":\n  - listitem: Add SQS, called Line, after Library door.\n- paragraph: Missing: Line.';
    const two = '- list "Orders for the builder":\n  - listitem: Add SQS.\n  - listitem: Add SQS.';
    expect((await run("studio-architect", ["Missing: Line."], "Missing", one)).outcome).toBe("passed");
    expect((await run("studio-architect", ["Missing: Line."], "Missing", two)).outcome).toBe("failed");
  });

  it("braille card wants the card, not the mission story", async () => {
    expect((await run("studio-braille-card", ["The school audio library. 6 parts and 4 links. Parts. Student"], "The school audio library")).outcome).toBe("passed");
    expect((await run("studio-braille-card", ["The school audio library. Teachers at a school in Lahore"], "The school audio library")).outcome).toBe("failed");
  });

  it("point first wants the short point before Say more", async () => {
    expect((await run("studio-point-first", ["It runs the code. Press Say more for the rest.", "The worker runs the code for each request."], "It runs the code for each request")).outcome).toBe("passed");
    expect((await run("studio-point-first", ["The worker runs the code for each request."], "It runs the code")).outcome).toBe("failed");
  });
});

describe("the score of every run is kept", () => {
  it("counts passes and runs per task over the history", async () => {
    const { passRates, simRun } = await import("./agent");
    const report = (task: string, outcome: "passed" | "failed") => ({ task, persona: "p", outcome, steps: [], confusing: [], costMicros: 10 });
    const one = simRun([report("a", "passed"), report("b", "failed")], new Date("2026-12-28T00:00:00Z"));
    const two = simRun([report("a", "failed")], new Date("2026-12-29T00:00:00Z"));
    expect(one).toEqual({ at: "2026-12-28T00:00:00.000Z", outcomes: { a: "passed", b: "failed" }, costMicros: 20 });
    expect(passRates([one, two])).toEqual([{ task: "a", passed: 1, runs: 2 }, { task: "b", passed: 0, runs: 1 }]);
  });
});
