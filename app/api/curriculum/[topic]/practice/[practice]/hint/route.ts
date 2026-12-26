import { hintFor, practiceById, topicById, type HintRung } from "@unseen/curriculum";
import { found } from "@/server/errors";
import { cached, route } from "@/server/http";

/**
 * The Socratic hint ladder for one practice task (F40): `?rung=1` a nudge, `2` a hint, `3` a worked
 * step. Built from the topic's own hand built facts, never a model, so it is static and cached.
 */
export const GET = route("practice.hint", async (request, { params }: RouteContext<"/api/curriculum/[topic]/practice/[practice]/hint">) => {
  const ids = await params;
  const topic = found(topicById(ids.topic));
  const practice = found(practiceById(topic, ids.practice));
  const rung = Number(new URL(request.url).searchParams.get("rung") ?? 1);
  return cached(hintFor(topic, practice, found([1, 2, 3].includes(rung) && (rung as HintRung))));
});
