import { curriculumTree, matchTopics, summarize } from "@unseen/curriculum";

/**
 * The structured curriculum (F39): levels, then subjects, then topic summaries.
 * With `?q=`, the topics that best match a typed or spoken request instead. Topics are hand built
 * and deterministic, so both answers are static and cacheable. Nothing about the query is stored.
 */
export function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q");
  const headers = { "cache-control": "public, max-age=3600" };
  if (q !== null) {
    const matches = matchTopics(q.slice(0, 300), 5).map((m) => ({ ...summarize(m.topic), score: m.score }));
    return Response.json({ query: q.slice(0, 300), matches }, { headers });
  }
  return Response.json(curriculumTree(), { headers });
}
