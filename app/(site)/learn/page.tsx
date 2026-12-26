import { Suspense } from "react";
import { curriculumTree, TOPICS } from "@unseen/curriculum";
import { PAGES, pageMetadata } from "@/components/page/pages";
import { LearnClient, type LearnLevel } from "./LearnClient";

export const metadata = pageMetadata(PAGES.learn);

/** The catalogue is built here, on the server: the browser gets titles, summaries and task ids only. */
export default function Page() {
  const practice = new Map(
    TOPICS.map((t) => [t.id, t.practice.map((p) => ({ id: p.id }))]),
  );
  const levels: LearnLevel[] = curriculumTree().levels.map((l) => ({
    id: l.id,
    title: l.title,
    subjects: l.subjects
      .filter((s) => s.topics.length > 0)
      .map((s) => ({
        id: s.id,
        title: s.title,
        topics: s.topics.map((t) => ({
          id: t.id,
          title: t.title,
          summary: t.summary,
          practice: practice.get(t.id) ?? [],
        })),
      })),
  }));
  return (
    <Suspense
      fallback={
        <main id="main" style={{ padding: "32px var(--page-margin)" }}>
          <h1>{PAGES.learn.title}</h1>
          <p>{PAGES.learn.purpose}</p>
        </main>
      }
    >
      <LearnClient levels={levels} />
    </Suspense>
  );
}
