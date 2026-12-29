import {
  isVoiceAction,
  memoryIntent,
  parseVoiceCommand,
  type AssistantMemory,
  type SpeechLanguage,
  type VoiceAction,
} from "@unseen/engine";
import { failureWords } from "@/components/ui/failures";
import { VOICE_KINDS, route, type BrainContext } from "@/core/v2/voiceBrain";
import type { PageBrainAction } from "./actions";

/**
 * From words to an answer (ADR-022, ADR-028). The free grammar first: "next point" needs no server.
 * Anything it does not know goes to the assistant, `POST /api/assistant`, which can only choose an
 * action from the same fixed list. The result always says who answered.
 */

/** Who answered, in the words the learner sees. */
export const FROM = {
  command: "Command",
  engine: "Calculated from the diagram",
  tutor: "Tutor",
  assistant: "Assistant",
  none: "Unseen",
} as const;
export type From = keyof typeof FROM;

export interface Understood {
  /** The words that were used: the first guess the grammar knows, else the best guess. */
  words: string;
  from: From;
  action?: VoiceAction;
  /** What the assistant said, when it said something itself. */
  say?: string;
  /** A voice brain action for a page (reader, scratchpad, live class, playground). */
  brain?: PageBrainAction;
}

export interface Reply {
  status: number;
  body: unknown;
  retryAfter?: string | null;
}

const VIA: Record<string, From> = {
  grammar: "command",
  engine: "engine",
  model: "assistant",
};

/** What to say when the assistant could not answer. Commands never need it. */
const STILL = "Commands such as next point or open Lessons still work.";
const trouble = (r: Reply | null) =>
  !r
    ? `There is no connection to the assistant. ${STILL}`
    : r.status === 429
      ? failureWords("rate_limited", {
          fallback: STILL,
          retryAfter: r.retryAfter,
        })
      : `The assistant is not available right now. ${STILL}`;

export async function understand(
  guesses: readonly string[],
  use: {
    /** The curriculum's matcher and its list of ids. */
    resolveTopic: (phrase: string) => { id: string; title: string } | null;
    isTopic: (id: string) => boolean;
    memory: AssistantMemory;
    language: SpeechLanguage;
    /** Sends a request to the assistant; null when it could not be reached. */
    ask: (body: Record<string, unknown>) => Promise<Reply | null>;
    /** The voice brain's context. Without it only the old grammar is used. */
    context?: BrainContext;
  },
): Promise<Understood> {
  const ctx = use.context;
  const known = (g: string) =>
    memoryIntent(g) !== null ||
    parseVoiceCommand(g, use) !== null ||
    (ctx !== undefined && route(g, ctx, use).tier !== 2);
  const words = (guesses.find(known) ?? guesses[0] ?? "").slice(0, 300);
  if (ctx) {
    const brain = fromBrain(words, ctx, use);
    if (brain) return brain;
  }
  // "Continue where I left off" needs the lessons remembered in this browser: the assistant answers it.
  const action = memoryIntent(words) ? null : parseVoiceCommand(words, use);
  if (action)
    return {
      words,
      from: action.kind === "askTutor" ? "tutor" : "command",
      action,
    };
  return askAssistant(words, use);
}

const VOICE_KIND_LIST: readonly string[] = VOICE_KINDS;

/**
 * The voice brain first (`route`). Tier 1 with a page action runs it; a tier 0 reply is spoken. A
 * phrase the old grammar knows keeps its old meaning, and tier 2 goes on to the assistant as before.
 */
function fromBrain(
  words: string,
  ctx: BrainContext,
  use: Parameters<typeof parseVoiceCommand>[1],
): Understood | null {
  const r = route(words, ctx, use);
  if (r.tier === 1 && !VOICE_KIND_LIST.includes(r.action.kind))
    return { words, from: "command", brain: r.action as PageBrainAction };
  if (r.tier === 0 && words.trim() && parseVoiceCommand(words, use) === null && memoryIntent(words) === null)
    return { words, from: "none", say: r.reply };
  return null;
}

/** Ask the assistant directly: a phrase the grammar does not know, or a question no page took. */
export async function askAssistant(
  words: string,
  use: Pick<
    Parameters<typeof understand>[1],
    "isTopic" | "memory" | "language" | "ask"
  >,
): Promise<Understood> {
  const r = await use.ask({
    text: words,
    memory: use.memory,
    language: use.language,
  });
  const body = (r?.status === 200 ? r.body : null) as {
    say?: unknown;
    action?: unknown;
    via?: unknown;
  } | null;
  const say =
    typeof body?.say === "string" && body.say.trim() ? body.say : undefined;
  if (!body || (!say && !body.action))
    return { words, from: "none", say: trouble(r) };
  return {
    words,
    from: VIA[String(body.via)] ?? "none",
    ...(isVoiceAction(body.action, use.isTopic) ? { action: body.action } : {}),
    ...(say ? { say } : {}),
  };
}
