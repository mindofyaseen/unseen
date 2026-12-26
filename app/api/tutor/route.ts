import {
  answerPhrases,
  hintFor,
  practiceById,
  topicById,
} from "@unseen/curriculum";
import { z } from "zod";
import { requireBudget } from "@/server/ai/budget";
import { guardrailConfig } from "@/server/ai/guardrail";
import { askTutor } from "@/server/ai/tutor";
import { ApiError, found } from "@/server/errors";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { ANSWER_MS, json, readJson, route } from "@/server/http";
import { Cursor, History, Language, Params, Voice } from "@/server/shapes";
import { DocSource, loadTrustedDoc } from "@/server/sources";
import { speakUrl } from "@/server/speech";

export const maxDuration = 30;

const Body = z.object({
  source: DocSource,
  question: z.string().min(1).max(300),
  history: History,
  params: Params.optional(),
  cursor: Cursor,
  /** A curriculum practice task in progress (F40); needs a topic source. The rung sets how much the tutor may say. */
  practice: z
    .object({
      id: z.string().max(80),
      rung: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    })
    .optional(),
  /** The tutor answers in this language when its guardrail can check it (ADR-061). */
  language: Language.optional(),
  /** Speak the answer with this natural voice (ADR-021); omitted: the client speaks it. */
  voice: Voice.optional(),
});

/** What the tutor may say about the practice task: its prompt, one hint and the answers it must keep to itself. */
function practiceOf({ source, practice }: z.infer<typeof Body>) {
  if (!practice) return undefined;
  const topic = source.kind === "topic" ? topicById(source.id) : undefined;
  const task = topic && practiceById(topic, practice.id);
  if (!task) throw new ApiError(400, "invalid_practice");
  return {
    prompt: task.task.prompt,
    rung: practice.rung,
    hint: hintFor(topic, task, practice.rung).text,
    answerPhrases: answerPhrases(topic, task),
  };
}

/**
 * AI Audio Tutor (F15). One question about one trusted diagram; Socratic, grounded and guarded.
 * The student's words are never stored or logged.
 */
export const POST = route(
  "tutor.ask",
  async (request) => {
    const deadline = Date.now() + ANSWER_MS;
    const body = await readJson(request, Body);
    if (!guardrailConfig()) throw new ApiError(503, "unavailable");
    const practice = practiceOf(body);
    const [loaded] = await Promise.all([
      loadTrustedDoc(body.source),
      enforce(visitor(request), LIMITS.tutorQuestion),
      requireBudget(),
    ]);
    const { doc, title } = found(loaded);
    const answer = await askTutor({
      doc,
      title,
      question: body.question,
      history: body.history,
      params: body.params,
      cursor: body.cursor,
      deadline,
      practice,
      language: body.language,
    });
    // The spoken text is the guardrail checked answer, never the client's words.
    // The natural voices are English voices: an answer in another language is spoken by the device.
    const audio =
      body.voice && answer.language === "en"
        ? await speakUrl(answer.answer, body.voice, {
            within: Math.min(6_000, deadline - Date.now()),
            keep: false,
          })
        : null;
    return json({
      answer: answer.answer,
      focus: answer.focus,
      outcome: answer.outcome,
      language: answer.language,
      audioUrl: audio?.url ?? null,
    });
  },
  "tutor_unavailable",
);
