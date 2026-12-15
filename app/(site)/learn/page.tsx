import type { Metadata } from "next";
import { TOPICS, curriculumTree, topicById } from "@unseen/curriculum";
import LearnClient, { type LearnLevel } from "./LearnClient";

export const metadata: Metadata = {
  title: "Learn STEM by ear: Unseen",
  description: `${TOPICS.length} hand built STEM topics from grade 9 to first year university. Study by ear, practise with graded tasks and track mastery, all by keyboard and sound.`,
};

/** The tree is built here, at build time, so the browser never builds the 50 diagrams (ADR-051). */
export default function LearnPage() {
  const tree = curriculumTree();
  const levels: LearnLevel[] = tree.levels.map((l) => ({
    id: l.id,
    title: l.title,
    subjects: l.subjects.map((s) => ({
      id: s.id,
      title: s.title,
      topics: s.topics.map((t) => ({ id: t.id, title: t.title, summary: t.summary, practice: topicById(t.id)!.practice.map((p) => ({ id: p.id })) })),
    })),
  }));
  return <LearnClient levels={levels} />;
}
