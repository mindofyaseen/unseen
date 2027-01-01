import { normalizePhrase, parseVoiceCommand, type VoiceOptions } from "@unseen/engine";
import { CHANGE_TEXT_MAX, NODE_NAME, RECALL_MAX, STEP_TEXT_MAX, isBrainAction, isSafeText, whyNotAllowed, type BrainAction, type PlaygroundConcept, type StudioOp } from "./actions";
import type { BrainContext } from "./context";
import { CLARIFY_REPLY, buildGroundedRequest, type GroundedRequest } from "./grounded";

/**
 * Tier 1 of the voice brain: a local, synchronous router with no network and no model.
 *
 * 1. The brain's own phrases (reader, scratchpad, live class, playground), read in the light of the
 *    context: "next" is the next paragraph in a document but the next key point in a diagram.
 * 2. Then the app's whole voice grammar (`parseVoiceCommand`), so every existing command still works.
 * 3. Only a phrase neither knows becomes a tier 2 grounded request (`grounded.ts`).
 *
 * A phrase that clearly asks for something this context cannot do ("resume reading" with no
 * document) gets a calm tier 0 reply that says what to do instead and runs nothing.
 */
export type RouteResult = { tier: 1; action: BrainAction } | { tier: 2; request: GroundedRequest } | { tier: 0; reply: string };

export const EMPTY_REPLY = "I did not hear anything. Say help to hear what you can say.";
export const RECALL_RANGE_REPLY = "I can recall steps one to nine by voice. Say read my steps to hear them all.";
export const STEP_EMPTY_REPLY = "Say add step, then the step, for example add step x equals 2.";
export const STEP_UNSAFE_REPLY = "I could not write that step. Please say it again in plain words.";

/** A match: the action, and whether the phrase can only mean it (strict) or might mean something else. */
type Match = { action: BrainAction; strict: boolean } | { reply: string };
type Rule = (t: string, raw: string, ctx: BrainContext) => Match | null;

const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  first: "1", second: "2", third: "3", fourth: "4", fifth: "5", sixth: "6", seventh: "7", eighth: "8", ninth: "9",
};

/** Number words one to nine (and first to ninth) as digits: "step three" is "step 3". */
export function toDigits(t: string): string {
  return t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/g, (w) => NUMBER_WORDS[w]!);
}

/** How a student may name each playground part, including words speech recognition often hears instead. */
const CONCEPT_WORDS: Record<PlaygroundConcept, string[]> = {
  client: ["client", "browser", "user", "users", "phone", "mobile app"],
  server: ["server", "web server", "app server", "backend", "instance", "ec2 instance"],
  database: ["database", "db", "data base", "sql database", "postgres database"],
  cache: ["cache", "cash", "redis", "memory cache"],
  queue: ["queue", "cue", "message queue", "sqs", "sqs queue"],
  load_balancer: ["load balancer", "balancer"],
  api_gateway: ["api gateway", "gateway", "api"],
  function: ["function", "lambda", "lambda function", "serverless function"],
  storage: ["storage", "bucket", "s3", "s3 bucket", "file storage", "object storage"],
  cdn: ["cdn", "content delivery network", "cloudfront"],
  stream: ["stream", "event stream", "data stream", "kinesis"],
  worker: ["worker", "background worker", "job worker"],
};
const CONCEPT_BY_WORD = new Map(Object.entries(CONCEPT_WORDS).flatMap(([concept, words]) => words.map((w) => [w, concept as PlaygroundConcept] as const)));

const inDocument = (ctx: BrainContext) => Boolean(ctx.document) && !ctx.diagram;
const strict = (action: BrainAction): Match => ({ action, strict: true });
const soft = (action: BrainAction): Match => ({ action, strict: false });
const reader = (op: Extract<BrainAction, { kind: "reader" }>["op"]): BrainAction => ({ kind: "reader", op });
const studio = (op: StudioOp): BrainAction => ({ kind: "playground", op });

/** The brain's phrases, in order. The first rule that matches wins. */
const RULES: Rule[] = [
  // Scratchpad. "repeat step 2", "step 3", "recall step three", "what was the second step".
  (t) => {
    const d = toDigits(t);
    const m =
      /^(?:(?:repeat|recall|read|say|go to|back to|what (?:was|is)|tell me)(?: me)? )?(?:the )?step (?:number )?(\d+)(?: again)?$/.exec(d) ??
      /^(?:(?:repeat|recall|read|what (?:was|is)) )?the (\d+)(?:st|nd|rd|th)? step(?: again)?$/.exec(d);
    if (!m) return null;
    const index = Number(m[1]);
    if (!Number.isInteger(index) || index < 1 || index > RECALL_MAX) return { reply: RECALL_RANGE_REPLY };
    return strict({ kind: "scratchpad", op: "recall", index });
  },
  // "add step x equals 2", "new step: 2x + 3 = 7". The text comes from the raw phrase, so maths signs survive.
  (_t, raw) => {
    const m = /^\s*(?:(?:hey|ok|okay)\s+)?(?:unseen\W*\s*)?(?:please\s+)?(?:(?:add|write)\s+(?:a\s+|the\s+|another\s+)?(?:new\s+)?step|new\s+step|write\s+down)\b\s*[:,-]?\s*(.*)$/i.exec(raw);
    if (!m) return null;
    const text = m[1]!.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
    if (!text) return { reply: STEP_EMPTY_REPLY };
    if (!isSafeText(text, STEP_TEXT_MAX)) return { reply: STEP_UNSAFE_REPLY };
    return strict({ kind: "scratchpad", op: "add_step", text });
  },
  (t) => (/^(undo|undo (that|it|the last step|my last step|last step)|take (that|it) back|(delete|remove|erase) (the |my )?last step)$/.test(t) ? strict({ kind: "scratchpad", op: "undo" }) : null),
  (t) =>
    /^(read|say|list|read back|read out)( me)?( all)?( of)? (my|the) steps$|^(read|list) all( the)? steps$|^what are my steps$/.test(t)
      ? strict({ kind: "scratchpad", op: "read_all" })
      : null,

  // Reader.
  (t) => (/^(open|read|load|choose|pick) (my|a) (pdf|document|file)$|^(open|read|load) my (book|textbook)$/.test(t) ? strict(reader("open_document")) : null),
  (t, _raw, ctx) => {
    if (/^(resume|continue|keep|carry on|go on|start) reading$|^(resume|continue) (the|my) (book|pdf|document|reading)$|^read on$|^pick up reading$/.test(t)) return strict(reader("resume_reading"));
    return /^(resume|continue|carry on)$/.test(t) && ctx.document ? soft(reader("resume_reading")) : null;
  },
  (t, _raw, ctx) => {
    if (/^(pause|stop|hold) (the )?(reading|book|document|pdf)$/.test(t)) return strict(reader("pause_reading"));
    return /^(pause|wait|hold on)$/.test(t) && inDocument(ctx) ? soft(reader("pause_reading")) : null;
  },
  (t) => (/^(go to |skip to |jump to )?(the )?next (diagram|figure|picture|graph|image|chart)$/.test(t) ? strict(reader("next_diagram")) : null),
  (t, _raw, ctx) => {
    if (/^(go to |skip to )?(the )?next (paragraph|block|section)$|^skip (this )?(paragraph|block|section)$/.test(t)) return strict(reader("next_block"));
    return /^(next|skip|skip this|keep going)$/.test(t) && inDocument(ctx) ? soft(reader("next_block")) : null;
  },
  (t, _raw, ctx) => {
    if (/^(go to )?(the )?(previous|last) (paragraph|block|section)$|^(go )?back (one|a) (paragraph|block|section)$/.test(t)) return strict(reader("previous_block"));
    return /^(previous|back|go back)$/.test(t) && inDocument(ctx) ? soft(reader("previous_block")) : null;
  },
  (t, _raw, ctx) => {
    if (/^(repeat|reread|read again)( the| that| this| the last)? sentence$|^(read|say) (that|the|the last) sentence again$/.test(t)) return strict(reader("repeat_sentence"));
    return /^(repeat|repeat that|say again|say that again|read that again|what did you say)$/.test(t) && inDocument(ctx) ? soft(reader("repeat_sentence")) : null;
  },

  // Live class.
  (t) =>
    /^(send|share|submit)( it| this| that| my work| my answer| my steps)? (to|with) (the |my )?teacher$/.test(t)
      ? strict({ kind: "classroom", op: "send_to_teacher" })
      : null,
  (t) => (/^(raise|put up) (my |a )?hand$|^put my hand up$|^hand up$/.test(t) ? strict({ kind: "classroom", op: "raise_hand" }) : null),

  // Playground.
  (t) => {
    const m = /^(add|insert|put in|place|create|drop in)( a| an| the| one| another)? (.+)$/.exec(t);
    const concept = m ? CONCEPT_BY_WORD.get(m[3]!) : undefined;
    return concept ? strict({ kind: "playground", op: "add_node", concept }) : null;
  },
  (t) => {
    const m = /^(connect|link|wire up|wire|attach) (?:the )?(.+?) (?:to|with|and) (?:the )?(.+)$/.exec(t);
    if (!m || !NODE_NAME.test(m[2]!) || !NODE_NAME.test(m[3]!) || m[2] === m[3]) return null;
    return strict({ kind: "playground", op: "connect", from: m[2]!, to: m[3]! });
  },
  (t, _raw, ctx) => {
    if (/^(run|start|play|begin)( the)? (simulation|sim)$|^simulate( it| this)?$/.test(t)) return strict({ kind: "playground", op: "run_simulation" });
    return /^(run|run it)$/.test(t) && ctx.playground ? soft({ kind: "playground", op: "run_simulation" }) : null;
  },
  // "what if I remove the cache". Without a playground this is a question for the tutor.
  (t, _raw, ctx) => {
    const m = /^what (?:if|happens if|would happen if) (?:i |we |you )?(.+)$/.exec(t);
    if (!m || !isSafeText(m[1]!, CHANGE_TEXT_MAX)) return null;
    const action: BrainAction = { kind: "playground", op: "what_if", change: m[1]! };
    return ctx.playground ? strict(action) : soft(action);
  },
  (t, _raw, ctx) => {
    if (/^(explain|describe) (this|the|that) (node|part|component|block)$|^what does (this|that|the) (node|part|component) do$/.test(t)) return strict({ kind: "playground", op: "explain_node" });
    return /^(explain this|explain it|explain that)$/.test(t) && ctx.playground?.selectedNodeId ? soft({ kind: "playground", op: "explain_node" }) : null;
  },

  // Cloud studio. Each runs only on the studio page; "say more" elsewhere falls through to the grammar.
  (t) =>
    /^(give me |start |open )?(a |the |my )?(path to walk|mental map)$|^(walk|give me) (a|the|my) path( to walk)?$|^let me walk a path$/.test(t) ? strict(studio("walk_path")) : null,
  (t) => (/^check (my|the) (path|walk)$|^is my path right$/.test(t) ? strict(studio("check_path")) : null),
  (t) =>
    /^(read|say)( me)? (the|my) (braille |plan )?card( aloud| out loud)?$|^(the |my )?braille card$|^read (the |my )?braille$/.test(t) ? strict(studio("read_card")) : null,
  (t) => (/^(say|tell me|give me) (more|the rest)$|^(say|tell me) more (about that|please)$/.test(t) ? soft(studio("say_more")) : null),
  (t) => (/^check (the|my) (build|builder)$|^check what (they|my friend|the builder) built$/.test(t) ? strict(studio("check_build")) : null),
];

/**
 * Route one phrase in one context. Synchronous, local and free: tier 1 runs an action, tier 2 is a
 * grounded request for the model, tier 0 is a reply to speak.
 */
export function route(phrase: string, ctx: BrainContext, options: VoiceOptions = {}): RouteResult {
  const t = normalizePhrase(phrase);
  if (!t) return { tier: 0, reply: EMPTY_REPLY };
  for (const rule of RULES) {
    const match = rule(t, phrase, ctx);
    if (!match) continue;
    if ("reply" in match) return { tier: 0, reply: match.reply };
    if (isBrainAction(match.action, ctx)) return { tier: 1, action: match.action };
    // A phrase that can only mean this action says why it cannot run; a soft one falls through.
    if (match.strict) return { tier: 0, reply: whyNotAllowed(match.action, ctx) ?? CLARIFY_REPLY };
  }
  const voice = parseVoiceCommand(phrase, options);
  if (voice) return { tier: 1, action: voice };
  return { tier: 2, request: buildGroundedRequest(phrase, ctx) };
}
