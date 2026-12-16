import { SPEECH_LANGUAGES, type SpeechLanguage } from "@unseen/engine";
import { z } from "zod";
import { runAssistant, type AssistantDeps } from "@/server/ai/assistant";
import { budgetAvailable, spend } from "@/server/ai/jobs";
import { guardrailConfig } from "@/server/ai/guardrail";
import { askTutor } from "@/server/ai/tutor";
import { chooseIntent } from "@/server/ai/voiceintent";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { DocSource, loadTrustedDoc } from "@/server/sources";
import { speakUrl } from "@/server/speech";
import type { StyleId } from "@unseen/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * The personal assistant (ADR-028): one entry point for everything a student asks, by voice or text.
 * Returns what to say, an optional whitelisted action for the browser to run and an optional key
 * point to move the sound cursor to. The student's words are never stored or logged.
 */
const Body = z.object({
  text: z.string().min(1).max(300),
  /** The diagram that is open, if any. Questions are answered only from its checked facts. */
  source: DocSource.optional(),
  history: z
    .array(z.object({ role: z.enum(["student", "tutor"]), text: z.string().min(1).max(600) }))
    .max(6)
    .default([]),
  params: z.record(z.string().max(32), z.number().finite()).optional(),
  cursor: z.tuple([z.number().finite(), z.number().finite()]).nullable().optional(),
  /** The student's recent lessons, kept in their browser (ADR-030). Never stored. */
  memory: z.object({ topics: z.array(z.string().max(64)).max(5) }).optional(),
  /** The student's spoken language; the tutor answers in it when the guardrail can check it (ADR-061). */
  language: z.enum(SPEECH_LANGUAGES.map((l) => l.id) as [SpeechLanguage, ...SpeechLanguage[]]).optional(),
  /** Speak the reply with this natural voice (ADR-021); omitted: the client speaks it. */
  voice: z
    .object({ voice: z.string().max(32), style: z.string().max(32).optional(), speed: z.number().min(0.5).max(2).optional() })
    .optional(),
});

/** When the day's AI budget is used up, simple commands still work through the grammar. */
const noModel: AssistantDeps = {
  chooseIntent: async () => ({ action: null, outcome: "none", costMicros: 0 }),
  askTutor: async () => ({ answer: "I cannot answer questions right now, please try again later. Commands like next point still work.", focus: null, outcome: "not_grounded", modelId: null, costMicros: 0, language: "en" }),
};

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  if (!hasBackend() || !guardrailConfig()) return json({ error: "assistant_unavailable" }, 503);
  const body = parsed.data;
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.assistant);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const loaded = body.source ? await loadTrustedDoc(body.source) : null;
    if (body.source && !loaded) return json({ error: "not_found" }, 404);
    const deps: AssistantDeps = (await budgetAvailable()) ? { chooseIntent, askTutor } : noModel;
    const reply = await runAssistant(
      { text: body.text, doc: loaded, history: body.history, params: body.params, cursor: body.cursor ?? null, memory: body.memory, language: body.language, deadline: Date.now() + 22_000 },
      deps,
    );
    await spend(reply.costMicros);
    // The spoken text is the assistant's own checked reply, never the client's words.
    const audio = body.voice && reply.say ? await speakUrl(reply.say, { voice: body.voice.voice, style: body.voice.style as StyleId | undefined, speed: body.voice.speed }, 6_000) : null;
    return json({ say: reply.say, action: reply.action, tool: reply.tool, focus: reply.focus, via: reply.via, outcome: reply.outcome, audioUrl: audio?.url ?? null });
  } catch (error) {
    console.error(JSON.stringify({ msg: "assistant failed", error: `${(error as Error).name}: ${(error as Error).message}`.slice(0, 200) }));
    return json({ error: "assistant_unavailable" }, 503);
  }
}
