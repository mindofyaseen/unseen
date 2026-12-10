import { VOICE_TOPIC_ID, normalizePhrase } from "./voicecommands";

/**
 * The assistant's memory of a student (ADR-030). Kept in the student's own browser only: the
 * lessons opened most recently, newest first. A copy goes with each assistant request so "continue
 * where I left off" works, and the server never stores it.
 */
export interface AssistantMemory {
  /** Curriculum topic ids, newest first, at most MEMORY_TOPICS. */
  topics: string[];
}

export const MEMORY_TOPICS = 5;

export const EMPTY_MEMORY: AssistantMemory = { topics: [] };

/** Drop anything that is not a valid memory, so old or tampered data never breaks the assistant. */
export function cleanMemory(raw: unknown): AssistantMemory {
  const topics = (raw as { topics?: unknown } | null)?.topics;
  if (!Array.isArray(topics)) return { topics: [] };
  const valid = topics.filter((t): t is string => typeof t === "string" && VOICE_TOPIC_ID.test(t));
  return { topics: [...new Set(valid)].slice(0, MEMORY_TOPICS) };
}

/** Put a lesson at the front of the memory. */
export function rememberTopic(memory: AssistantMemory, topic: string): AssistantMemory {
  if (!VOICE_TOPIC_ID.test(topic)) return memory;
  return { topics: [topic, ...memory.topics.filter((t) => t !== topic)].slice(0, MEMORY_TOPICS) };
}

export type MemoryIntent = "resume" | "recall";

const RESUME =
  /^(continue|resume|carry on|keep going|go on)( (where|from where) i (left off|stopped|was))?$|^(continue|resume|open|go back to|back to|take me back to)( to)? (my|the) (last|previous|recent) (lesson|topic)$|^(continue|resume) (my|the) (lesson|studying|study)$|^pick up where i (left off|stopped)$|^back to my lesson$|^(my )?last lesson$/;
const RECALL =
  /^what (was|have) i (been )?(studying|learning|doing)( last( time)?)?$|^what did i (study|learn|do) last( time)?$|^(what are )?my (recent|last) (lessons|topics)$|^recent (lessons|topics)$|^what lessons (have i done|did i do)$/;

/** "Continue where I left off" (resume) or "what was I studying" (recall), else null. */
export function memoryIntent(text: string): MemoryIntent | null {
  const t = normalizePhrase(text);
  if (RESUME.test(t)) return "resume";
  if (RECALL.test(t)) return "recall";
  return null;
}

/** "A", "A and B", "A, B and C": no Oxford comma. */
export function spokenList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
