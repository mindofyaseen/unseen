import { topicById } from "@unseen/curriculum";
import { found } from "@/server/errors";
import { cached, route } from "@/server/http";

/**
 * One curriculum topic (F39): objectives, the study script, the exact Tactile diagram and the
 * graded practice tasks. Static content, so cached. Tours and the tutor take `{ kind: "topic", id }`.
 */
export const GET = route("curriculum.topic", async (_request, { params }: RouteContext<"/api/curriculum/[topic]">) =>
  cached(found(topicById((await params).topic))),
);
