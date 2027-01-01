/**
 * Blind Persona Simulator (F20, ADR-058), the pure half. A model plays a blind student: it gets only
 * what a screen reader user gets (the accessibility tree as text, what the live regions just said
 * and the page title), never pixels, and acts only through keys, named controls and labelled
 * fields. The loop, the observation and the action whitelist are here and unit tested with a
 * scripted model and a fake page; the Playwright page and the Bedrock model are plugged in by the
 * runner.
 */

export interface Observation {
  url: string;
  title: string;
  /** Playwright's ARIA snapshot of the page: roles, names and states, as a screen reader exposes them. */
  tree: string;
  /** Text the live regions announced since the last step, in order. */
  heard: string[];
}

export type SimAction =
  | { kind: "press"; key: string }
  | { kind: "activate"; role: "button" | "link" | "checkbox" | "radio" | "tab" | "menuitem" | "option"; name: string }
  | { kind: "fill"; label: string; text: string }
  | { kind: "select"; label: string; option: string }
  | { kind: "done"; answer: string }
  | { kind: "giveUp"; reason: string };

export const SIM_KEYS = [
  "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", "Enter", "Space", "Escape", "Tab", "Shift+Tab", "F6", "Shift+F6",
  "l", "L", "k", "K", "d", "D", "w", "W", "t", "T", "n", "N", "p", "P", "r", "R", "h", "H", "?", "1", "2", "3", "4", "5",
] as const;

const ROLES = ["button", "link", "checkbox", "radio", "tab", "menuitem", "option"] as const;

export const SIM_LIMITS = { steps: 25, treeChars: 6000, heardChars: 1500, text: 200 } as const;

/** Turn the model's tool input into a whitelisted action, or null. Never trusts the shape it got. */
export function toSimAction(raw: unknown): SimAction | null {
  if (!raw || typeof raw !== "object") return null;
  const r = { ...(raw as Record<string, unknown>) };
  const str = (v: unknown, max: number = SIM_LIMITS.text) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  // Two slips the simulator model makes often, and whose meaning is plain: "name" for a field's label, and
  // a role and name with no kind (an activation). Each is still checked like any other action.
  const kind = r.kind ?? (r.role !== undefined && r.name !== undefined ? "activate" : undefined);
  if ((kind === "fill" || kind === "select") && r.label === undefined) r.label = r.name;
  switch (kind) {
    case "press": {
      const key = str(r.key, 20);
      return key && (SIM_KEYS as readonly string[]).includes(key) ? { kind: "press", key } : null;
    }
    case "activate": {
      const name = str(r.name);
      return name && (ROLES as readonly unknown[]).includes(r.role) ? { kind: "activate", role: r.role as (typeof ROLES)[number], name } : null;
    }
    case "fill": {
      const label = str(r.label);
      const text = typeof r.text === "string" ? r.text.slice(0, SIM_LIMITS.text) : null;
      return label && text !== null ? { kind: "fill", label, text } : null;
    }
    case "select": {
      const label = str(r.label);
      const option = str(r.option);
      return label && option ? { kind: "select", label, option } : null;
    }
    case "done":
      return { kind: "done", answer: str(r.answer, 400) ?? "" };
    case "giveUp":
      return { kind: "giveUp", reason: str(r.reason, 400) ?? "" };
    default:
      return null;
  }
}

/** The observation as the model's message: trimmed so one step stays small. */
export function describeObservation(o: Observation, step: number): string {
  const heard = o.heard.join(" | ").slice(-SIM_LIMITS.heardChars);
  const tree = o.tree.length > SIM_LIMITS.treeChars ? `${o.tree.slice(0, SIM_LIMITS.treeChars)}\n(the rest of the page is cut)` : o.tree;
  return `Step ${step}. Page: ${o.title} (${new URL(o.url).pathname})\nYou just heard: ${heard || "nothing"}\nThe page as your screen reader exposes it:\n${tree}`;
}

export interface SimTask {
  id: string;
  persona: string;
  start: string;
  goal: string;
  /**
   * The task succeeded when the model says done and this check passes. `answer` is a case blind regular
   * expression. `heard` and `tree` are plain text; `heardMatch` is a case blind regular expression one
   * announcement must match and `treeMatch` a regular expression the last accessibility tree must match.
   */
  check: { heard?: string; heardMatch?: string; path?: string; answer?: string; tree?: string; treeMatch?: string };
}

export interface StepRecord {
  step: number;
  action: SimAction | null;
  heard: string[];
  /** Why the step went wrong, if it did: a refused action or a control that was not found. */
  problem?: string;
}

export interface SimReport {
  task: string;
  persona: string;
  outcome: "passed" | "failed" | "gave_up" | "out_of_steps";
  steps: StepRecord[];
  answer?: string;
  /** Announcements a student would find hard: empty, repeated three times in a row or very long. */
  confusing: string[];
  costMicros: number;
}

export interface SimPage {
  observe(): Promise<Observation>;
  act(action: Exclude<SimAction, { kind: "done" | "giveUp" }>): Promise<void>;
}

export interface SimModel {
  /** Choose the next action from the history of observations and actions. */
  next(messages: { role: "user" | "assistant"; text: string }[]): Promise<{ raw: unknown; costMicros: number }>;
}

const passes = (task: SimTask, o: Observation, answer: string, heardAll: string[]) => {
  const c = task.check;
  if (c.path && new URL(o.url).pathname !== c.path) return false;
  if (c.heard && !heardAll.some((h) => h.toLowerCase().includes(c.heard!.toLowerCase()))) return false;
  if (c.heardMatch && !heardAll.some((h) => new RegExp(c.heardMatch!, "i").test(h))) return false;
  if (c.answer && !new RegExp(c.answer, "i").test(answer)) return false;
  if (c.tree && !o.tree.includes(c.tree)) return false;
  if (c.treeMatch && !new RegExp(c.treeMatch).test(o.tree)) return false;
  return true;
};

/** Announcements a real student would stumble on. */
export function confusingAnnouncements(heard: string[]): string[] {
  const out = new Set<string>();
  heard.forEach((h, i) => {
    if (h.length > 400) out.add(`Very long (${h.length} characters): ${h.slice(0, 80)}...`);
    if (i >= 2 && h === heard[i - 1] && h === heard[i - 2]) out.add(`Repeated three times: ${h.slice(0, 120)}`);
  });
  return [...out];
}

/** Run one task to the end: the model acts until it says done, gives up or runs out of steps. */
export async function runTask(task: SimTask, page: SimPage, model: SimModel, maxSteps: number = SIM_LIMITS.steps): Promise<SimReport> {
  const messages: { role: "user" | "assistant"; text: string }[] = [];
  const steps: StepRecord[] = [];
  const heardAll: string[] = [];
  let cost = 0;
  let obs = await page.observe();
  heardAll.push(...obs.heard);
  for (let step = 1; step <= maxSteps; step++) {
    messages.push({ role: "user", text: describeObservation(obs, step) });
    const reply = await model.next(messages);
    cost += reply.costMicros;
    const action = toSimAction(reply.raw);
    messages.push({ role: "assistant", text: JSON.stringify(reply.raw ?? null).slice(0, 400) });
    if (!action) {
      // The refused input is kept (short) so a report shows what the model tried, not only that it failed.
      const tried = JSON.stringify(reply.raw ?? null).slice(0, 160);
      steps.push({ step, action: null, heard: [], problem: `The model chose an action outside the whitelist: ${tried}` });
      obs = { ...obs, heard: ["(That action is not allowed. Use one of the listed actions.)"] };
      continue;
    }
    if (action.kind === "done" || action.kind === "giveUp") {
      steps.push({ step, action, heard: [] });
      const answer = action.kind === "done" ? action.answer : action.reason;
      const outcome = action.kind === "giveUp" ? "gave_up" : passes(task, obs, answer, heardAll) ? "passed" : "failed";
      return { task: task.id, persona: task.persona, outcome, steps, answer, confusing: confusingAnnouncements(heardAll), costMicros: cost };
    }
    let problem: string | undefined;
    try {
      await page.act(action);
    } catch (error) {
      problem = `Could not do it: ${error instanceof Error ? error.message.split("\n")[0]!.slice(0, 160) : "unknown error"}`;
    }
    obs = await page.observe();
    heardAll.push(...obs.heard);
    if (problem) obs = { ...obs, heard: [...obs.heard, `(${problem})`] };
    // A student pressing the same key again and again with nothing new announced is lost: say so,
    // as a real student would notice, and record it as a finding.
    const last = steps.slice(-3);
    if (!problem && obs.heard.length === 0 && last.length === 3 && last.every((s) => JSON.stringify(s.action) === JSON.stringify(action) && s.heard.length === 0)) {
      problem = "The same action four times with nothing new announced.";
      obs = { ...obs, heard: ["(Nothing new was announced after the same action four times. Try something else the page mentioned.)"] };
    }
    steps.push({ step, action, heard: obs.heard, ...(problem ? { problem } : {}) });
  }
  return { task: task.id, persona: task.persona, outcome: "out_of_steps", steps, confusing: confusingAnnouncements(heardAll), costMicros: cost };
}

/** A report as Markdown, for people. */
export function reportMarkdown(reports: SimReport[]): string {
  const passed = reports.filter((r) => r.outcome === "passed").length;
  const lines = [`# Blind Persona Simulator`, "", `${passed} of ${reports.length} tasks passed. Model cost ${(reports.reduce((a, r) => a + r.costMicros, 0) / 1e6).toFixed(4)} USD.`, ""];
  for (const r of reports) {
    lines.push(`## ${r.task} (${r.persona}): ${r.outcome.replace("_", " ")}`, "");
    if (r.answer) lines.push(`Answer: ${r.answer}`, "");
    for (const s of r.steps) {
      const what = s.action ? JSON.stringify(s.action) : "(refused)";
      lines.push(`${s.step}. ${what}${s.heard.length ? ` heard: ${s.heard.join(" | ").slice(0, 300)}` : ""}${s.problem ? ` **${s.problem}**` : ""}`);
    }
    if (r.confusing.length) lines.push("", "Confusing announcements:", ...r.confusing.map((c) => `- ${c}`));
    lines.push("");
  }
  return lines.join("\n");
}

/** One line of the run history: when, and each task's outcome. Kept across runs, so a score is per run. */
export interface SimRun {
  at: string;
  outcomes: Record<string, SimReport["outcome"]>;
  costMicros: number;
}

export const simRun = (reports: readonly SimReport[], at: Date): SimRun => ({
  at: at.toISOString(),
  outcomes: Object.fromEntries(reports.map((r) => [r.task, r.outcome])),
  costMicros: reports.reduce((a, r) => a + r.costMicros, 0),
});

/** Per task: passes and runs over the history, so one lucky or unlucky run is seen as such. */
export function passRates(history: readonly SimRun[]): { task: string; passed: number; runs: number }[] {
  const by = new Map<string, { passed: number; runs: number }>();
  for (const run of history)
    for (const [task, outcome] of Object.entries(run.outcomes)) {
      const r = by.get(task) ?? { passed: 0, runs: 0 };
      r.runs++;
      if (outcome === "passed") r.passed++;
      by.set(task, r);
    }
  return [...by].map(([task, r]) => ({ task, ...r })).sort((a, b) => a.task.localeCompare(b.task));
}

export const passRatesMarkdown = (history: readonly SimRun[]): string =>
  [`## Pass rate over ${history.length} runs`, "", "| Task | Passed | Runs |", "| --- | --- | --- |", ...passRates(history).map((r) => `| ${r.task} | ${r.passed} | ${r.runs} |`), ""].join("\n");
