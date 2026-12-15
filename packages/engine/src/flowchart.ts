import { assertTactileDoc, TACTILE_SCHEMA_ID, type Landmark, type TactileDoc, type TactileDocInput } from "@unseen/tactile-schema";

/**
 * Flowcharts as exact Tactile documents (F19). A flowchart is given as steps and links; the layout
 * is computed (each step one level below the step that first reaches it), so a teacher or the AI
 * never has to place boxes. Walked node by node, a student hears each step and its ways on, with
 * "yes" and "no" on the branches of a decision.
 */

export type FlowStepKind = "start" | "end" | "process" | "decision" | "io";

export interface FlowStep {
  id: string;
  kind: FlowStepKind;
  /** The words in the box, for example "Is n even?" or "n = n / 2". */
  text?: string;
}

export interface FlowLink {
  from: string;
  to: string;
  /** Branch words, for example "yes" or "no". Every link out of a decision needs one. */
  label?: string;
}

export interface FlowchartInput {
  id: string;
  title: string;
  steps: FlowStep[];
  links: FlowLink[];
  subject?: string;
  locale?: string;
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}.`);

const KIND_WORD: Record<FlowStepKind, string> = { start: "Start", end: "End", process: "Step", decision: "Decision", io: "Input or output" };

/** The spoken name of a step: "Start", "Decision: is n even?", "Step: n = n / 2". */
export const flowStepName = (s: FlowStep) => (s.text && s.kind !== "start" && s.kind !== "end" ? `${KIND_WORD[s.kind]}: ${s.text}` : s.text ? `${KIND_WORD[s.kind]}, ${s.text}` : KIND_WORD[s.kind]);

/** Problems with a flowchart, in words; empty when it is sound. */
export function flowchartProblems(input: Pick<FlowchartInput, "steps" | "links">): string[] {
  const problems: string[] = [];
  const ids = new Set(input.steps.map((s) => s.id));
  if (ids.size !== input.steps.length) problems.push("Two steps share an id.");
  const starts = input.steps.filter((s) => s.kind === "start");
  if (starts.length !== 1) problems.push("A flowchart needs exactly one start.");
  if (!input.steps.some((s) => s.kind === "end")) problems.push("A flowchart needs an end.");
  for (const l of input.links) if (!ids.has(l.from) || !ids.has(l.to)) problems.push(`A link uses an unknown step: ${l.from} to ${l.to}.`);
  for (const s of input.steps) {
    const out = input.links.filter((l) => l.from === s.id);
    if (s.kind === "decision" && (out.length < 2 || out.some((l) => !l.label))) problems.push(`Decision ${s.id} needs two or more labelled branches.`);
    if (s.kind === "end" && out.length > 0) problems.push(`End ${s.id} cannot lead anywhere.`);
    if (s.kind !== "end" && out.length === 0) problems.push(`Step ${s.id} leads nowhere.`);
  }
  // Every step must be reachable from the start.
  if (starts.length === 1) {
    const seen = new Set([starts[0]!.id]);
    const queue = [starts[0]!.id];
    while (queue.length) {
      const at = queue.shift()!;
      for (const l of input.links)
        if (l.from === at && !seen.has(l.to)) {
          seen.add(l.to);
          queue.push(l.to);
        }
    }
    for (const s of input.steps) if (!seen.has(s.id)) problems.push(`Step ${s.id} cannot be reached from the start.`);
  }
  for (const s of input.steps) if ((s.text ?? "").length > 120) problems.push(`Step ${s.id} has more than 120 characters; keep a box short.`);
  return problems;
}

export function docFromFlowchart(input: FlowchartInput): TactileDoc {
  const problems = flowchartProblems(input);
  if (problems.length) throw new Error(`${input.id}: ${problems.join(" ")}`);
  const byId = new Map(input.steps.map((s) => [s.id, s]));
  const start = input.steps.find((s) => s.kind === "start")!;

  // Levels by breadth first search from the start: a loop back keeps the level of its first visit.
  const level = new Map<string, number>([[start.id, 0]]);
  const order: string[] = [start.id];
  for (let i = 0; i < order.length; i++) {
    const at = order[i]!;
    for (const l of input.links)
      if (l.from === at && !level.has(l.to)) {
        level.set(l.to, level.get(at)! + 1);
        order.push(l.to);
      }
  }
  const rows = new Map<number, string[]>();
  for (const id of order) rows.set(level.get(id)!, [...(rows.get(level.get(id)!) ?? []), id]);
  const widest = Math.max(...[...rows.values()].map((r) => r.length));
  const at = new Map<string, [number, number]>();
  // Columns sit wider apart than rows, so an arrow that loops back up passes clear of the boxes
  // it skips: the loop reads as a triangle, not a line over other steps.
  const COL = 2.5;
  for (const [lv, ids] of rows) ids.forEach((id, i) => at.set(id, [(i - (ids.length - 1) / 2) * COL, -lv * 1.5]));

  const elements: TactileDocInput["elements"] = [];
  const landmarks: Landmark[] = [];
  for (const id of order) {
    const step = byId.get(id)!;
    elements.push({ id: `s-${id}`, type: "node", at: at.get(id)!, label: flowStepName(step) });
    const out = input.links.filter((l) => l.from === id);
    const ways = out.map((l) => `${l.label ? `${l.label}: ` : ""}${flowStepName(byId.get(l.to)!)}`).join("; ");
    landmarks.push({ id: `s-${id}-lm`, kind: "node", at: at.get(id)!, on: [`s-${id}`], say: clip(`${flowStepName(step)}${ways ? `${/[.?!]$/.test(flowStepName(step)) ? "" : "."} Then ${ways}` : ""}`, 200) });
  }
  input.links.forEach((l, i) => {
    elements.push({ id: `l${i + 1}-${l.from}-${l.to}`, type: "edge", from: `s-${l.from}`, to: `s-${l.to}`, directed: true, ...(l.label ? { value: l.label } : {}) });
  });

  const depth = Math.max(...level.values());
  const half = Math.max(1, ((widest - 1) / 2) * COL);
  const decisions = input.steps.filter((s) => s.kind === "decision").length;
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: input.id,
    meta: { title: input.title, subject: input.subject ?? "cs.flowcharts", locale: input.locale ?? "en", source: { kind: "template" }, confidence: "high", verification: { status: "teacher_verified" } },
    space: { dimensions: 2, x: { min: -half - 0.75, max: half + 0.75, label: "position" }, y: { min: -depth * 1.5 - 0.75, max: 0.75, label: "step" } },
    elements,
    landmarks,
    narration: {
      summary: `A flowchart with ${input.steps.length} steps and ${decisions} decision${decisions === 1 ? "" : "s"}. Walk it from the start: down follows the selected way, left and right choose a branch.`,
      tour: order.slice(0, 30).map((id) => landmarks.find((l) => l.id === `s-${id}-lm`)!.say!),
    },
  });
}
