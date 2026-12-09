import { hintFor, practiceById, topicById, type HintRung } from "@unseen/curriculum";

/**
 * The Socratic hint ladder for one practice task (F40): `?rung=1` a nudge, `2` a hint, `3` a worked
 * step. Built from the topic's own hand built facts, never a model, so it is static and cached.
 */
export async function GET(request: Request, { params }: { params: Promise<{ topic: string; practice: string }> }) {
  const { topic: topicId, practice: practiceId } = await params;
  const rung = Number(new URL(request.url).searchParams.get("rung") ?? "1");
  const topic = topicById(topicId);
  const practice = topic && practiceById(topic, practiceId);
  if (!topic || !practice || ![1, 2, 3].includes(rung)) return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  return Response.json(hintFor(topic, practice, rung as HintRung), { headers: { "cache-control": "public, max-age=3600" } });
}
