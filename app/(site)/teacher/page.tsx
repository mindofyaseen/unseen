import { Suspense } from "react";
import { TOPICS } from "@unseen/curriculum";
import { PAGES, pageMetadata } from "@/components/page/pages";
import type { PracticeOptions } from "@/components/teacher/TestsSection";
import { TeacherClient } from "./TeacherClient";

export const metadata = pageMetadata(PAGES.teacher);

/** The practice tasks for the test builder come from the server, so the browser never loads the curriculum. */
export default function Page() {
  const options: PracticeOptions = TOPICS.filter((t) => t.practice.length).map(
    (t) => ({
      topicId: t.id,
      title: t.title,
      items: t.practice.map((p) => ({ id: p.id, prompt: p.task.prompt })),
    }),
  );
  return (
    <Suspense
      fallback={
        <main id="main" style={{ padding: "32px var(--page-margin)" }}>
          <h1>{PAGES.teacher.title}</h1>
        </main>
      }
    >
      <TeacherClient options={options} />
    </Suspense>
  );
}
