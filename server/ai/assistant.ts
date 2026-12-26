import "server-only";
import { matchTopic, topicById } from "@unseen/curriculum";
import { ASSISTANT_HELP, ASSISTANT_LINES, answerExactly, buildDoc, cleanMemory, confirmAction, memoryIntent, parseVoiceCommand, spokenList, toolForAction, type AssistantToolId, type SpeechLanguage, type VoiceAction } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { budgetAvailable } from "./budget";
import { askTutor, type TutorTurn } from "./tutor";
import { chooseIntent } from "./voiceintent";

/**
 * The personal assistant (ADR-028): one entry point for everything a student asks.
 *
 * 1. The free grammar first: simple commands ("next", "where am I", "open the library") need no model.
 * 2. Otherwise a small model picks one action from the same whitelist (`chooseIntent`).
 * 3. A question about the open diagram is answered exactly by the engine when it can be computed
 *    (slope, roots, current, angles: ADR-029), with no model at all. Other diagram questions go to
 *    the grounded tutor, which answers from the diagram's checked facts and is checked again by the
 *    guardrail.
 * 4. Every other action goes back to the browser to run, with a short spoken confirmation.
 * 5. "Plot y equals x squared" or "build a circuit with ..." is built exactly by the engine (draw by ear).
 * 6. "Continue where I left off" and "what was I studying" use the memory the browser sends
 *    (ADR-030). The server never stores it.
 *
 * The assistant never invents an action, a page or a number. The student's words are never
 * stored or logged.
 */

export interface AssistantInput {
  text: string;
  /** The diagram the student has open, already loaded from a trusted source. */
  doc?: { doc: TactileDoc; title?: string } | null;
  history?: TutorTurn[];
  params?: Record<string, number>;
  cursor?: [number, number] | null;
  /** The student's recent lessons, from their own browser. Ids are checked against the curriculum. */
  memory?: unknown;
  /** The student's spoken language, passed to the tutor (ADR-061). */
  language?: SpeechLanguage;
  /** Epoch ms by which the reply must be ready. */
  deadline: number;
}

export interface AssistantReply {
  /** What to say to the student. */
  say: string;
  /** An action for the browser to run, or null when the reply is only spoken. */
  action: VoiceAction | null;
  /** The tool that handled the request, or null when nothing fit. */
  tool: AssistantToolId | null;
  /** A key point to move the sound cursor to. */
  focus: { id: string; at: [number, number] } | null;
  /** grammar or engine: no model was used. model: the model chose. */
  via: "grammar" | "engine" | "model" | "none";
  outcome: "done" | "answered" | "not_grounded" | "blocked_input" | "no_diagram" | "no_memory" | "not_built" | "not_understood" | "no_budget";
  /** The language of `say`. The assistant's own lines are English; the browser translates them (ADR-062). */
  language: SpeechLanguage;
  costMicros: number;
}

const resolveTopic = (phrase: string) => {
  const t = matchTopic(phrase);
  return t ? { id: t.id, title: t.title } : null;
};

export const NOT_UNDERSTOOD = ASSISTANT_LINES.notUnderstood;
export const NO_MEMORY = ASSISTANT_LINES.noMemory;
export const NO_DIAGRAM = ASSISTANT_LINES.noDiagram;
export const NO_BUDGET = ASSISTANT_LINES.noBudget;

export interface AssistantDeps {
  chooseIntent: typeof chooseIntent;
  askTutor: typeof askTutor;
  /** Whether today's AI budget still allows a model call. Asked only when one is needed. */
  budget?: () => Promise<boolean>;
}

const realDeps: AssistantDeps = { chooseIntent, askTutor, budget: () => budgetAvailable() };

/** Time for choosing an action, so that enough is left for the tutor. Both together take 1 to 3 seconds on real logs. */
const CHOOSE_MS = 8_000;

export async function runAssistant(input: AssistantInput, deps: AssistantDeps = realDeps): Promise<AssistantReply> {
  const reply = await decide(input, deps);
  return { language: "en", ...reply };
}

/** The reply, without a language when it is one of the assistant's own English lines. */
async function decide(input: AssistantInput, deps: AssistantDeps): Promise<Omit<AssistantReply, "language"> & { language?: SpeechLanguage }> {
  const text = input.text.replace(/\s+/g, " ").trim().slice(0, 300);
  let costMicros = 0;
  let via: AssistantReply["via"] = "grammar";
  const remembered = memoryIntent(text);
  if (remembered) {
    const topics = cleanMemory(input.memory).topics.flatMap((id) => topicById(id) ?? []);
    const last = topics[0];
    if (!last) return { say: NO_MEMORY, action: null, tool: "study", focus: null, via, outcome: "no_memory", costMicros };
    if (remembered === "resume") {
      const action: VoiceAction = { kind: "openTopic", topic: last.id, title: last.title };
      return { say: `${ASSISTANT_LINES.pickingUp} ${confirmAction(action)}`, action, tool: "study", focus: null, via, outcome: "done", costMicros };
    }
    const say = `You recently studied ${spokenList(topics.slice(0, 3).map((t) => t.title))}. Say continue to open ${last.title} again.`;
    return { say, action: null, tool: "study", focus: null, via, outcome: "answered", costMicros };
  }
  let action = parseVoiceCommand(text, { resolveTopic });
  // The grammar sends any question to the tutor; here the model decides, because "what homework do
  // I have" is not about the diagram. Only an explicit "ask the tutor ..." skips the model.
  if (action?.kind === "askTutor" && !/^\W*(ask|tutor)\b/i.test(text)) action = null;
  // A question the engine can compute needs no model at all (ADR-029).
  const exact = (q: string) => (input.doc ? answerExactly(input.doc.doc, q, { params: input.params, cursor: input.cursor ?? null }) : null);
  if (!action || action.kind === "askTutor") {
    const hit = exact(action?.kind === "askTutor" ? action.question : text);
    if (hit) return { say: hit.say, action: null, tool: "ask_diagram", focus: hit.focus, via: "engine", outcome: "answered", costMicros };
  }
  const noBudget = { say: NO_BUDGET, action: null, tool: null, focus: null, via: "none", outcome: "no_budget", costMicros } as const;
  const allowed = async () => !deps.budget || deps.budget();
  if (!action) {
    if (!(await allowed())) return noBudget;
    const intent = await deps.chooseIntent(text, Math.min(input.deadline, Date.now() + CHOOSE_MS));
    costMicros += intent.costMicros;
    if (intent.outcome === "blocked_input") return { say: NOT_UNDERSTOOD, action: null, tool: null, focus: null, via: "model", outcome: "blocked_input", costMicros };
    action = intent.action;
    via = "model";
  }
  if (!action) return { say: NOT_UNDERSTOOD, action: null, tool: null, focus: null, via: via === "model" ? "model" : "none", outcome: "not_understood", costMicros };

  if (action.kind === "askTutor") {
    if (!input.doc) return { say: NO_DIAGRAM, action: null, tool: "ask_diagram", focus: null, via, outcome: "no_diagram", costMicros };
    const computed = via === "model" ? exact(action.question) : null;
    if (computed) return { say: computed.say, action: null, tool: "ask_diagram", focus: computed.focus, via, outcome: "answered", costMicros };
    if (via === "grammar" && !(await allowed())) return noBudget;
    const answer = await deps.askTutor({
      doc: input.doc.doc,
      title: input.doc.title,
      question: action.question,
      history: input.history ?? [],
      params: input.params,
      cursor: input.cursor ?? null,
      deadline: input.deadline,
      language: input.language,
    });
    costMicros += answer.costMicros;
    const outcome = answer.outcome === "answered" ? "answered" : answer.outcome === "blocked_input" ? "blocked_input" : "not_grounded";
    return { say: answer.answer, action: null, tool: "ask_diagram", focus: answer.focus, via, outcome, costMicros, language: answer.language };
  }

  // Draw by ear: the engine builds the diagram here only to say what it is (or why it cannot
  // exist). The browser builds the same document from the same spec, so no document is sent.
  if (action.kind === "build") {
    const built = buildDoc(action.spec);
    if (!built.ok) return { say: built.say, action: null, tool: "build", focus: null, via, outcome: "not_built", costMicros };
    return { say: built.say, action, tool: "build", focus: null, via, outcome: "done", costMicros };
  }

  const say = action.kind === "help" ? ASSISTANT_HELP : confirmAction(action);
  return { say, action, tool: toolForAction(action), focus: null, via, outcome: "done", costMicros };
}
