import { curriculumTree } from "@unseen/curriculum";
import { PAGES, pageMetadata } from "@/components/page/pages";
import { OfflineClient } from "./OfflineClient";

export const metadata = pageMetadata(PAGES.offline);

/** The levels a learner can save, by id, name and lessons. The page checks this device against them. */
export default function Page() {
  const levels = curriculumTree().levels.map((l) => ({
    id: l.id,
    title: l.title,
    topics: l.subjects.flatMap((s) =>
      s.topics.map((t) => ({ id: t.id, title: t.title })),
    ),
  }));
  return <OfflineClient levels={levels} />;
}
