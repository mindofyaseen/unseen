"use client";

import SaveLevel from "@/components/offline/SaveLevel";
import { useMemo, useState } from "react";
import Link from "next/link";
import { nextStep, stageOf, type Stage } from "@unseen/curriculum/mastery";
import { useMembership, useProgress } from "@/components/learn/learner";

export interface LearnTopic {
  id: string;
  title: string;
  summary: string;
  practice: { id: string }[];
}
export interface LearnLevel {
  id: string;
  title: string;
  subjects: { id: string; title: string; topics: LearnTopic[] }[];
}

const STAGE_TEXT: Record<Stage, string> = { new: "Not started", studied: "Studied", practising: "Practising", mastered: "Mastered" };

/**
 * The curriculum (F39): every topic by level and subject, with this browser's progress, a search
 * that understands phrases like "grade 11 hyperbola", and the topic to continue with.
 */
export default function LearnClient({ levels }: { levels: LearnLevel[] }) {
  const progress = useProgress();
  const membership = useMembership();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; ids: string[] } | null>(null);
  const byId = useMemo(() => new Map(levels.flatMap((l) => l.subjects.flatMap((s) => s.topics)).map((t) => [t.id, t])), [levels]);
  const subjectCounts = useMemo(() => {
    const counts = new Map<string, { title: string; count: number }>();
    for (const l of levels) for (const s of l.subjects) counts.set(s.id, { title: s.title, count: (counts.get(s.id)?.count ?? 0) + s.topics.length });
    return [...counts.entries()].map(([id, v]) => ({ id, ...v }));
  }, [levels]);
  const topicCount = byId.size;

  // The matcher needs the whole curriculum, so it loads with the first search, not with the page.
  async function search(q: string) {
    setQuery(q);
    if (!q.trim()) return setFound(null);
    const { matchTopics } = await import("@unseen/curriculum");
    setFound({ query: q, ids: matchTopics(q, 8).map((m) => m.topic.id) });
  }
  const results = query.trim() && found?.query === query ? found.ids.map((id) => byId.get(id)!).filter(Boolean) : null;

  // Continue: the first topic started but not mastered, in curriculum order.
  const resume = (() => {
    for (const level of levels)
      for (const subject of level.subjects)
        for (const topic of subject.topics) {
          const stage = stageOf(topic, progress[topic.id]);
          if (stage === "studied" || stage === "practising") return { topic, step: nextStep(topic, progress[topic.id]) };
        }
    return null;
  })();
  const mastered = [...byId.values()].filter((t) => stageOf(t, progress[t.id]) === "mastered").length;

  const card = (s: LearnTopic) => {
    const stage = stageOf(s, progress[s.id]);
    const n = s.practice.length;
    return (
      <li key={s.id} className={`topic-card stage-${stage}`}>
        <Link href={`/learn/${s.id}`}>
          <span className="topic-title">{s.title}</span>
          <span className="topic-summary">{s.summary}</span>
          <span className="topic-meta">
            {STAGE_TEXT[stage]}, {n} practice task{n === 1 ? "" : "s"}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <main id="main" className="learn-main">
      <div className="learn-top">
        <section className="learn-hero" aria-labelledby="learn-title">
          <p className="eyebrow">
            <span aria-hidden="true">[02]</span> Curriculum, grade 9 to university
          </p>
          <h1 id="learn-title" className="display">
            <span className="line">
              <span>Learn STEM</span>
            </span>{" "}
            <span className="line">
              <span>by ear.</span>
            </span>
          </h1>
          <p className="lede">
            {topicCount} topics written by hand with exact diagrams. Study each one by ear, explore its diagram as sound, then practise with tasks the engine grades. Your progress
            stays in this browser.
          </p>
          <dl className="home-facts">
            <div>
              <dt>Topics</dt>
              <dd>{topicCount}</dd>
            </div>
            <div>
              <dt>Mastered here</dt>
              <dd>{mastered}</dd>
            </div>
            <div>
              <dt>Class</dt>
              <dd>{membership ? membership.classTitle : <Link href="/learn/class">Join a class</Link>}</dd>
            </div>
          </dl>
        </section>
        <ul className="learn-subjects" aria-label="Topics by subject">
          {subjectCounts.map((s, i) => (
            <li key={s.id}>
              <span className="learn-subjects-index" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="learn-subjects-name">{s.title}</span>
              <span className="learn-subjects-count">
                {s.count} <span className="sr-only">topics</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {resume && (
        <section className="learn-resume" aria-labelledby="resume-title">
          <h2 id="resume-title" className="eyebrow">
            Continue where you left off
          </h2>
          <p>
            <Link href={`/learn/${resume.topic.id}${resume.step.kind === "practice" ? "#practice" : "#study"}`} className="btn btn-primary" data-magnetic>
              {resume.topic.title}: {resume.step.kind === "practice" ? `practice task ${resume.step.index + 1}` : "study"}
            </Link>
          </p>
        </section>
      )}

      <search className="learn-search">
        <label htmlFor="topic-search" className="eyebrow">
          Find a topic
        </label>
        <input
          id="topic-search"
          type="search"
          value={query}
          onChange={(e) => void search(e.target.value)}
          placeholder="For example: grade 11 hyperbola, Ohm's law, binary search"
          autoComplete="off"
          aria-describedby="search-count"
        />
        <p id="search-count" className="learn-count" aria-live="polite">
          {results ? (results.length ? `${results.length} topic${results.length === 1 ? "" : "s"} found.` : "No topic matches. Try another word.") : ""}
        </p>
      </search>

      {results ? (
        <section aria-label="Search results">
          <ol className="topic-grid">{results.map(card)}</ol>
        </section>
      ) : (
        levels.map((level, li) => (
          <section key={level.id} className="learn-level" aria-labelledby={`level-${level.id}`}>
            <h2 id={`level-${level.id}`} className="display-2">
              <span className="learn-level-index" aria-hidden="true">
                {String(li + 1).padStart(2, "0")}
              </span>
              {level.title}
            </h2>
            <SaveLevel levelTitle={level.title} topicIds={level.subjects.flatMap((sub) => sub.topics.map((t) => t.id))} />
            {level.subjects.map((subject) => (
              <div key={subject.id} className="learn-subject">
                <h3>
                  {subject.title} <span className="learn-subject-count">({subject.topics.length})</span>
                </h3>
                <ol className="topic-grid">{subject.topics.map(card)}</ol>
              </div>
            ))}
          </section>
        ))
      )}
    </main>
  );
}
