import { z } from "zod";
import { runAssistant } from "@/server/ai/assistant";
import { guardrailConfig } from "@/server/ai/guardrail";
import { ApiError, found } from "@/server/errors";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { ANSWER_MS, json, readJson, route } from "@/server/http";
import { Cursor, History, Language, Params, Voice } from "@/server/shapes";
import { DocSource, loadTrustedDoc } from "@/server/sources";
import { speakUrl } from "@/server/speech";

export const maxDuration = 30;

const Body = z.object({
  text: z.string().min(1).max(300),
  /** The diagram that is open, if any. Questions are answered only from its checked facts. */
  source: DocSource.optional(),
  history: History,
  params: Params.optional(),
  cursor: Cursor,
  /** The student's recent lessons, kept in their browser (ADR-030). Never stored. */
  memory: z.object({ topics: z.array(z.string().max(64)).max(5) }).optional(),
  /** The tutor answers in this language when its guardrail can check it (ADR-061). */
  language: Language.optional(),
  /** Speak the reply with this natural voice (ADR-021); omitted: the client speaks it. */
  voice: Voice.optional(),
});

/**
 * The personal assistant (ADR-028): one entry point for everything a student asks, by voice or text.
 * Returns what to say, an optional whitelisted action for the browser to run and an optional key
 * point to move the sound cursor to. The student's words are never stored or logged.
 */
export const POST = route(
  "assistant.ask",
  async (request) => {
    const deadline = Date.now() + ANSWER_MS;
    const body = await readJson(request, Body);
    if (!guardrailConfig()) throw new ApiError(503, "unavailable");
    const { text, source, history, params, cursor, memory, language } = body;
    const [loaded] = await Promise.all([
      source ? loadTrustedDoc(source) : null,
      enforce(visitor(request), LIMITS.assistant),
    ]);
    const doc = source ? found(loaded) : null;
    const reply = await runAssistant({
      text,
      doc,
      history,
      params,
      cursor,
      memory,
      language,
      deadline,
    });
    // The spoken text is the assistant's own checked reply, never the client's words.
    // The natural voices are English voices: an answer in another language is spoken by the device.
    const audio =
      body.voice && reply.say && reply.language === "en"
        ? await speakUrl(reply.say, body.voice, {
            within: Math.min(6_000, deadline - Date.now()),
            keep: false,
          })
        : null;
    return json({
      say: reply.say,
      action: reply.action,
      tool: reply.tool,
      focus: reply.focus,
      via: reply.via,
      outcome: reply.outcome,
      language: reply.language,
      audioUrl: audio?.url ?? null,
    });
  },
  "assistant_unavailable",
);
