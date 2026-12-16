import { z } from "zod";
import { budgetAvailable, spend } from "@/server/ai/jobs";
import { guardrailConfig } from "@/server/ai/guardrail";
import { askTutor } from "@/server/ai/tutor";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { DocSource, loadTrustedDoc } from "@/server/sources";
import { speakUrl } from "@/server/speech";
import { SPEECH_LANGUAGES, type SpeechLanguage, type StyleId } from "@unseen/engine";
import { answerPhrases, hintFor, practiceById, topicById, type HintRung } from "@unseen/curriculum";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * AI Audio Tutor (F15). One question about one trusted diagram; Socratic, grounded and guarded.
 * The student's words are never stored or logged.
 */
const Body = z.object({
  source: DocSource,
  question: z.string().min(1).max(300),
  history: z
    .array(z.object({ role: z.enum(["student", "tutor"]), text: z.string().min(1).max(600) }))
    .max(6)
    .default([]),
  params: z.record(z.string().max(32), z.number().finite()).optional(),
  cursor: z.tuple([z.number().finite(), z.number().finite()]).nullable().optional(),
  /** A curriculum practice task in progress (F40); needs a topic source. The rung sets how much the tutor may say. */
  practice: z.object({ id: z.string().max(80), rung: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).optional(),
  /** The student's spoken language (ADR-061); the tutor answers in it when its guardrail can check it. */
  language: z.enum(SPEECH_LANGUAGES.map((l) => l.id) as [SpeechLanguage, ...SpeechLanguage[]]).optional(),
  /** Speak the answer with this natural voice (ADR-021); omitted: the client speaks it. */
  voice: z
    .object({ voice: z.string().max(32), style: z.string().max(32).optional(), speed: z.number().min(0.5).max(2).optional() })
    .optional(),
});

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  if (!hasBackend() || !guardrailConfig()) return json({ error: "tutor_unavailable" }, 503);
  const body = parsed.data;
  let practice: Parameters<typeof askTutor>[0]["practice"];
  if (body.practice) {
    const topic = body.source.kind === "topic" ? topicById(body.source.id) : undefined;
    const p = topic && practiceById(topic, body.practice.id);
    if (!topic || !p) return json({ error: "invalid_practice" }, 400);
    const rung = body.practice.rung as HintRung;
    practice = { prompt: p.task.prompt, rung, hint: hintFor(topic, p, rung).text, answerPhrases: answerPhrases(topic, p) };
  }
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.tutorQuestion);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    if (!(await budgetAvailable())) return json({ error: "daily_ai_budget_reached" }, 503);
    const loaded = await loadTrustedDoc(body.source);
    if (!loaded) return json({ error: "not_found" }, 404);
    const answer = await askTutor({
      doc: loaded.doc,
      title: loaded.title,
      question: body.question,
      history: body.history,
      params: body.params,
      cursor: body.cursor ?? null,
      deadline: Date.now() + 22_000,
      practice,
      language: body.language,
    });
    await spend(answer.costMicros);
    // The spoken text is the guardrail checked answer, never the client's words.
    // The natural voices are English voices: an answer in another language is spoken by the device.
    const audio = body.voice && answer.language === "en" ? await speakUrl(answer.answer, { voice: body.voice.voice, style: body.voice.style as StyleId | undefined, speed: body.voice.speed }, 6_000) : null;
    return json({ answer: answer.answer, focus: answer.focus, outcome: answer.outcome, language: answer.language, audioUrl: audio?.url ?? null });
  } catch (error) {
    console.error(JSON.stringify({ msg: "tutor failed", source: body.source.kind, error: `${(error as Error).name}: ${(error as Error).message}`.slice(0, 200) }));
    return json({ error: "tutor_unavailable" }, 503);
  }
}
