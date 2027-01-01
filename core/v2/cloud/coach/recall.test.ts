import { describe, expect, it } from "vitest";
import { nodeName, resolveNode } from "../graph";
import { MISSIONS, missionById } from "./missions";
import { checkRecall, recallPieces, recallQuestion, recallTask } from "./recall";

const name = (m: (typeof MISSIONS)[number], id: string) => nodeName(resolveNode(m.plan.nodes.find((n) => n.id === id)!)!);

describe("mental map", () => {
  it.each(MISSIONS.map((m) => [m.id, m] as const))("%s: shortest path passes, a shuffled one fails at the right hop", (_id, m) => {
    const task = recallTask(m.plan);
    expect(task).not.toBeNull();
    const t = task!;
    expect(t.path.length).toBeGreaterThanOrEqual(3);
    expect(t.path[0]).toBe(t.from);
    expect(t.path.at(-1)).toBe(t.to);

    const names = t.path.map((id) => name(m, id));
    const good = checkRecall(m.plan, t, names.join(" then "));
    expect(good).toMatchObject({ ok: true, steps: t.path.length - 1 });
    expect(good.said).toContain(names.join(", then "));

    // Swap the first two parts after the start. A shortest path has no shortcut, so hop one fails.
    const mixed = [names[0], names[2], names[1], ...names.slice(3)];
    const bad = checkRecall(m.plan, t, mixed.join(", "));
    expect(bad.ok).toBe(false);
    expect(bad.firstWrong).toBe(1);
    expect(bad.said).toContain("is not linked to");

    const lost = checkRecall(m.plan, t, `${names[0]} then flying carpet then ${names.at(-1)}`);
    expect(lost).toMatchObject({ ok: false, firstWrong: 1 });
    expect(lost.said).toContain('"flying carpet"');
  });

  it("asks the audio library question and forgives case, articles, plurals and arrows", () => {
    const m = missionById("audio-library")!;
    const t = recallTask(m.plan)!;
    expect(recallQuestion(m.plan, t)).toBe(
      'Without hearing your plan, say the path a request takes from the Student to the Lesson list. Name each part and put "then" between them.',
    );
    expect(checkRecall(m.plan, t, "the student -> LIBRARY DOORS, lambda and the lesson lists").ok).toBe(true);
    // The start may be left out.
    expect(checkRecall(m.plan, t, "library door then library worker then lesson list").ok).toBe(true);
  });

  it("says where a path stops early and when nothing was said", () => {
    const m = missionById("audio-library")!;
    const t = recallTask(m.plan)!;
    const short = checkRecall(m.plan, t, "student, library door");
    expect(short).toMatchObject({ ok: false, steps: 1, firstWrong: 2 });
    expect(short.said).toContain("Keep going to the Lesson list");
    expect(checkRecall(m.plan, t, "  ,  ").ok).toBe(false);
    expect(recallPieces("x then b to c, d and e -> f")).toEqual(["x", "b", "c", "d", "e", "f"]);
  });

  it("has no task when no path of two links exists", () => {
    const plan = { nodes: [{ id: "visitor", actor: "user" }, { id: "site", service: "amplify" }], edges: [{ from: "visitor", to: "site" }] };
    expect(recallTask(plan)).toBeNull();
  });
});
