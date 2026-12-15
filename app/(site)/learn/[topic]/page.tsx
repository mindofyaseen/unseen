import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LEVELS, SUBJECTS, TOPICS, topicById } from "@unseen/curriculum";
import TopicClient from "./TopicClient";

export function generateStaticParams() {
  return TOPICS.map((t) => ({ topic: t.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ topic: string }> }): Promise<Metadata> {
  const topic = topicById((await params).topic);
  if (!topic) return { title: "Topic not found: Unseen" };
  return { title: `${topic.title}: Learn by ear on Unseen`, description: topic.doc.narration?.summary ?? topic.objectives[0] };
}

export default async function TopicPage({ params }: { params: Promise<{ topic: string }> }) {
  const id = (await params).topic;
  const topic = topicById(id);
  if (!topic) notFound();
  // Only this topic and its neighbours go to the browser; building all 50 diagrams there is slow (ADR-051).
  const siblings = TOPICS.filter((t) => t.level === topic.level && t.subject === topic.subject);
  const at = siblings.findIndex((t) => t.id === id);
  const link = (t: (typeof TOPICS)[number] | undefined) => (t ? { id: t.id, title: t.title } : null);
  return (
    <TopicClient
      topic={topic}
      index={at}
      levelTitle={LEVELS.find((l) => l.id === topic.level)!.title}
      subjectTitle={SUBJECTS.find((s) => s.id === topic.subject)!.title}
      prev={link(siblings[at - 1])}
      next={link(siblings[at + 1])}
    />
  );
}
