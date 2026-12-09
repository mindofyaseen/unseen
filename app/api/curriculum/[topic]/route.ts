import { TOPIC_ID, topicById } from "@unseen/curriculum";

/**
 * One curriculum topic (F39): objectives, the study script, the exact Tactile diagram and the
 * graded practice tasks. Static content, so cached. Tours and the tutor take `{ kind: "topic", id }`.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/curriculum/[topic]">) {
  const { topic: id } = await ctx.params;
  const topic = TOPIC_ID.test(id) ? topicById(id) : undefined;
  if (!topic) return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  return Response.json(topic, { headers: { "cache-control": "public, max-age=3600" } });
}
