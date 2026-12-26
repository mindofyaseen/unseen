import type { HomeworkAnswer } from "@unseen/engine";
import type { Task } from "@unseen/tactile-schema";
import { num } from "./format";

/** The supporting tools a Lab can offer, in the order they are folded under the controls. */
export type ToolId =
  "guide" | "feel" | "tour" | "ask" | "braille" | "copy" | "share";
export const ALL_TOOLS: readonly ToolId[] = [
  "guide",
  "feel",
  "tour",
  "ask",
  "braille",
  "copy",
  "share",
];
/** Graded work (homework, tests) offers no tutor and no tour: the answer is the student's own. */
export const ASSESSED_TOOLS: readonly ToolId[] = [
  "guide",
  "feel",
  "braille",
  "copy",
];

const TOOL_WORDS: Record<ToolId, string> = {
  guide: "the sound guide",
  feel: "sound and voice settings",
  tour: "the guided tour",
  ask: "the tutor",
  braille: "the Braille line",
  copy: "touch copies",
  share: "sharing",
};

/** What each kind of task asks, in one line: the same words in practice, homework and tests. */
export const TASK_HELP: Record<Task["kind"], string> = {
  move_landmark: "Move the point to the answer, then submit.",
  mark_points:
    "Mark each answer with Mark this point (M). Undo (U) takes back the last one.",
  set_params: "Set the values, then submit. The values below are your answer.",
  connect:
    "Connect two junctions by name, or press C on one junction and C on another. Undo (U) takes it back.",
  free: "Explore, then submit. Your teacher reviews it.",
};

const list = (words: string[]) =>
  words.length < 2
    ? (words[0] ?? "")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/**
 * The help allowed with this work, said before it starts (Design Plan: "Show the permitted help").
 * Moving, listening, Describe and the reading are never taken away.
 */
export function helpSentence(tools: readonly ToolId[], hints: boolean): string {
  const allowed = tools.filter((t) => t !== "share").map((t) => TOOL_WORDS[t]);
  const not = [
    ...(hints ? [] : ["hints"]),
    ...ALL_TOOLS.filter((t) => t !== "share" && !tools.includes(t)).map(
      (t) => TOOL_WORDS[t],
    ),
  ];
  const base = `Moving by sound, Describe and the reading always work${allowed.length ? `, with ${list(allowed)}` : ""}.`;
  return not.length ? `${base} Not available here: ${list(not)}.` : base;
}

/**
 * What makes up the answer for each kind of task, so the answer row shows only the controls that
 * count: marks, connections, the point's own position or the values. A free task may use any.
 */
export function answerParts(task: Task): {
  mark: boolean;
  connect: boolean;
  point: boolean;
  values: boolean;
} {
  const k = task.kind;
  return {
    mark: k === "mark_points" || k === "free",
    connect: k === "connect" || k === "free",
    point: k === "move_landmark",
    values: k === "set_params",
  };
}

/**
 * What is still missing before an answer can be sent, or null when it can be. An empty answer gets a
 * plain instruction instead of a zero score (Motion Guide, Homework).
 */
export function answerGap(
  task: Task,
  answer: { marks: number; edges: number },
): string | null {
  if (task.kind === "mark_points" && answer.marks === 0)
    return "Mark at least one point first, with Mark this point (M).";
  if (task.kind === "connect" && answer.edges === 0)
    return "Connect at least two junctions first.";
  return null;
}

/**
 * A saved answer in one line, so Change answer can repeat the last confirmed version (Motion Guide,
 * "Student test"): "2 marks: 1, 0 and 3, 0". The point's position is the answer only when moving it is the task.
 */
export function answerSummary(
  task: Task,
  answer: HomeworkAnswer,
  names: (id: string) => string = (id) => id,
): string {
  const pt = (p: readonly [number, number]) => `${num(p[0])}, ${num(p[1])}`;
  switch (task.kind) {
    case "mark_points":
      return answer.marks.length
        ? `${answer.marks.length} mark${answer.marks.length === 1 ? "" : "s"}: ${list(answer.marks.map(pt))}`
        : "No marks";
    case "connect":
      return answer.edges.length
        ? `${answer.edges.length} connection${answer.edges.length === 1 ? "" : "s"}: ${list(answer.edges.map(([a, b]) => `${names(a)} to ${names(b)}`))}`
        : "No connections";
    case "set_params":
      return (
        list(
          Object.entries(answer.params).map(([k, v]) => `${k} = ${num(v)}`),
        ) || "No values"
      );
    case "move_landmark":
      return `The point at ${pt(answer.cursor)}`;
    case "free":
      return "Explored";
  }
}
