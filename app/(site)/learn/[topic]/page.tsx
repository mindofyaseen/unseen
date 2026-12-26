import { printMath } from "@/components/lab/format";
import type { Metadata } from "next";
import { LEVELS, SUBJECTS, TOPICS, topicById } from "@unseen/curriculum";
import { TopicClient } from "./TopicClient";

/** The topics are the ones built in advance; any other name is a wrong address (`app/not-found.tsx`). */
export const dynamicParams = false;
export function generateStaticParams() {
  return TOPICS.map((t) => ({ topic: t.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ topic: string }>;
}): Promise<Metadata> {
  const topic = topicById((await params).topic)!;
  return {
    title: `${printMath(topic.title)}: Learn on Unseen`,
    description: topic.doc.narration?.summary ?? topic.objectives[0],
  };
}

/** One topic. Only this topic and its neighbours' names go to the browser (ADR-051). */
export default async function Page({
  params,
}: {
  params: Promise<{ topic: string }>;
}) {
  const id = (await params).topic;
  const topic = topicById(id)!;
  const siblings = TOPICS.filter(
    (t) => t.level === topic.level && t.subject === topic.subject,
  );
  const at = siblings.findIndex((t) => t.id === id);
  const link = (t: (typeof TOPICS)[number] | undefined) =>
    t ? { id: t.id, title: t.title } : null;
  return (
    <TopicClient
      topic={topic}
      levelTitle={LEVELS.find((l) => l.id === topic.level)!.title}
      subjectTitle={SUBJECTS.find((s) => s.id === topic.subject)!.title}
      prev={link(siblings[at - 1])}
      next={link(siblings[at + 1])}
    />
  );
}
