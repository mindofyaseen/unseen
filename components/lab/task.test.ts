import { describe, expect, it } from "vitest";
import {
  ALL_TOOLS,
  ASSESSED_TOOLS,
  TASK_HELP,
  answerGap,
  answerParts,
  answerSummary,
  helpSentence,
} from "./task";

describe("task rules", () => {
  it("has one line of help for every kind of task", () => {
    for (const kind of [
      "move_landmark",
      "mark_points",
      "set_params",
      "connect",
      "free",
    ] as const)
      expect(TASK_HELP[kind]).toMatch(/\.$/);
  });
  it("says which help is allowed and which is not", () => {
    const graded = helpSentence(ASSESSED_TOOLS, false);
    expect(graded).toContain(
      "Not available here: hints, the guided tour and the tutor.",
    );
    expect(graded).toContain("the Braille line");
    expect(helpSentence(ALL_TOOLS, true)).not.toContain("Not available");
  });
  it("names what is missing instead of sending an empty answer", () => {
    expect(
      answerGap(
        { kind: "mark_points", prompt: "p", target: { points: [[0, 0]] } },
        { marks: 0, edges: 0 },
      ),
    ).toMatch(/Mark at least one point/);
    expect(
      answerGap(
        { kind: "mark_points", prompt: "p", target: { points: [[0, 0]] } },
        { marks: 1, edges: 0 },
      ),
    ).toBeNull();
    expect(
      answerGap(
        { kind: "connect", prompt: "p", target: { edges: [["a", "b"]] } },
        { marks: 0, edges: 0 },
      ),
    ).toMatch(/Connect/);
    expect(
      answerGap({ kind: "free", prompt: "p" }, { marks: 0, edges: 0 }),
    ).toBeNull();
  });
  it("repeats a saved answer in one line", () => {
    const answer = {
      cursor: [2, -1] as [number, number],
      marks: [
        [1, 0],
        [3, 0],
      ] as [number, number][],
      params: { a: 2 },
      edges: [["n1", "n2"]] as [string, string][],
    };
    expect(
      answerSummary(
        { kind: "mark_points", prompt: "p", target: { points: [] } },
        answer,
      ),
    ).toBe("2 marks: 1, 0 and 3, 0");
    expect(
      answerSummary(
        { kind: "connect", prompt: "p", target: { edges: [] } },
        answer,
        (id) => id.toUpperCase(),
      ),
    ).toBe("1 connection: N1 to N2");
    expect(
      answerSummary(
        { kind: "set_params", prompt: "p", target: { params: {} } },
        answer,
      ),
    ).toBe("a = 2");
    expect(
      answerSummary(
        { kind: "move_landmark", prompt: "p", target: { at: [0, 0] } },
        answer,
      ),
    ).toBe("The point at 2, \u22121");
  });
  it("shows only the answer controls a task uses", () => {
    expect(
      answerParts({
        kind: "move_landmark",
        prompt: "p",
        target: { at: [0, 0] },
      }),
    ).toEqual({ mark: false, connect: false, point: true, values: false });
    expect(
      answerParts({ kind: "mark_points", prompt: "p", target: { points: [] } })
        .mark,
    ).toBe(true);
    expect(
      answerParts({ kind: "connect", prompt: "p", target: { edges: [] } })
        .connect,
    ).toBe(true);
    expect(
      answerParts({ kind: "set_params", prompt: "p", target: { params: {} } })
        .values,
    ).toBe(true);
  });
});
