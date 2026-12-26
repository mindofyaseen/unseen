import { curriculumTree, matchTopics, summarize } from "@unseen/curriculum";
import { cached, route } from "@/server/http";

/**
 * The structured curriculum (F39): levels, then subjects, then topic summaries.
 * With `?q=`, the topics that best match a typed or spoken request instead. Topics are hand built
 * and deterministic, so both answers are static and cacheable. Nothing about the query is stored.
 */
export const GET = route("curriculum.read", (request) => {
  const query = new URL(request.url).searchParams.get("q")?.slice(0, 300);
  if (query === undefined) return cached(curriculumTree());
  const matches = matchTopics(query, 5).map((m) => ({ ...summarize(m.topic), score: m.score }));
  return cached({ query, matches });
});
