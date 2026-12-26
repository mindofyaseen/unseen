"use client";

import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { printMath } from "@/components/lab/format";
import { MathText } from "@/components/ui/MathText";
import { named } from "@/components/ui/named";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { hintFor, type HintRung } from "@unseen/curriculum/hints";
import {
  isMastered,
  nextStep,
  speakProgress,
  stageOf,
} from "@unseen/curriculum/mastery";
import type { Topic } from "@unseen/curriculum/types";
import {
  DiagramLab,
  type NextMove,
  type Submission,
  type SubmitResult,
} from "@/components/lab/DiagramLab";
import { exploreSuggestion } from "@/components/learn/explore";
import {
  progressStore,
  studentToken,
  useMembership,
  useProgress,
} from "@/components/learn/learner";
import { usePracticeMemory } from "@/components/learn/practiceMemory";
import { StageMark } from "@/components/learn/Rows";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { rememberLesson } from "@/components/settings/memory";
import { Icon } from "@/components/ui/Icon";
import s from "@/components/page/paper.module.css";

type TopicLink = { id: string; title: string } | null;
const RUNGS: HintRung[] = [1, 2, 3];

/**
 * One topic (design plan, "10 Learn a topic"): the breadcrumb, progress in words with Say my
 * progress, what you will be able to do, the study script (Read it aloud marks the paragraph being
 * read, Stop reading, Mark as studied), then the Lab with one change to try. Practice opens a task in
 * the same Lab: the Lab shows the task and its answer row, this page adds Hint 1 to 3 in order and
 * the next move. The open task and its hints come back after a visit elsewhere, and the learner's own
 * explore values come back after practice.
 */
export function TopicClient({
  topic,
  levelTitle,
  subjectTitle,
  prev,
  next,
}: {
  topic: Topic;
  levelTitle: string;
  subjectTitle: string;
  prev: TopicLink;
  next: TopicLink;
}) {
  const all = useProgress();
  const progress = all[topic.id];
  const membership = useMembership();
  const [memory, saveMemory] = usePracticeMemory(topic.id);
  const { regions, say, read, stop } = useSpeaker();
  const [reading, setReading] = useState<number | null>(null);
  /** The learner's own values in the explore Lab, given back when they return from practice. */
  const [mine, setMine] = useState<Readonly<Record<string, number>> | null>(
    null,
  );
  const practiceHead = useRef<HTMLHeadingElement>(null);
  const openIndex = topic.practice.findIndex((p) => p.id === memory.open);
  const task = openIndex >= 0 ? topic.practice[openIndex]! : null;
  const rung = task ? Math.min(3, memory.hints[task.id] ?? 0) : 0;
  const hints = task
    ? RUNGS.slice(0, rung).map((r) => ({
        rung: r,
        text: hintFor(topic, task, r).text,
      }))
    : [];
  const step = nextStep(topic, progress);
  const suggestion = exploreSuggestion(topic.doc);
  const changedValues =
    mine &&
    topic.doc.params.some(
      (p) => mine[p.id] !== undefined && mine[p.id] !== p.value,
    );

  useEffect(() => rememberLesson(topic.id), [topic.id]);

  async function toggleRead() {
    if (reading !== null) {
      stop();
      setReading(null);
      return;
    }
    await read(topic.study, setReading);
  }

  function open(id: string | null) {
    saveMemory({ ...memory, open: id });
    focusSoon(() => practiceHead.current);
  }

  function askHint() {
    if (!task || rung >= 3) return;
    const r = (rung + 1) as HintRung;
    saveMemory({
      ...memory,
      hints: { ...memory.hints, [task.id]: r },
    });
    say(`Hint ${r}. ${hintFor(topic, task, r).text}`);
  }

  /** The next move after a result: the next task, or the next topic once this one is done. */
  function nextMoves(index: number): NextMove[] {
    const after = topic.practice[index + 1];
    if (after) return [{ label: "Next task", onClick: () => open(after.id) }];
    return next
      ? [
          {
            label: `Next topic: ${printMath(next.title)}`,
            href: `/learn/${next.id}`,
          },
        ]
      : [{ label: "All topics", href: "/learn" }];
  }

  /**
   * Graded here by the engine and kept on this device; in a study class the server grades it again
   * and keeps it, and only its confirmation counts as saved.
   */
  async function submit(sub: Submission): Promise<SubmitResult> {
    if (!task) return null;
    let grade = sub.grade;
    const token = studentToken();
    if (token) {
      const res = await fetch(
        `/api/curriculum/${topic.id}/practice/${task.id}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-student-token": token,
          },
          body: JSON.stringify({ answer: sub.answer, hintsUsed: rung }),
        },
      ).catch(() => null);
      const body = (await res?.json().catch(() => null)) as {
        grade?: typeof grade;
      } | null;
      if (!res?.ok || !body?.grade) return null;
      grade = body.grade;
    }
    const after = progressStore().attempt(topic.id, task.id, grade.score, rung);
    const mastered = isMastered(after.practice[task.id]);
    return {
      label: token ? "Saved" : "Saved on this device",
      grade,
      say: `${grade.summary}${rung ? ` You used ${rung} hint${rung === 1 ? "" : "s"}, so this attempt does not count toward mastery.` : ""}${mastered ? " Task mastered." : ""}`,
      next: nextMoves(openIndex),
    };
  }

  return (
    <main id="main" className={s.main}>
      {regions}
      <nav aria-label="Breadcrumb" className={s.crumbs}>
        <ol>
          <li>
            <Link href={PAGES.learn.href}>{PAGES.learn.title}</Link>
          </li>
          <li>
            {levelTitle}, {subjectTitle}
          </li>
        </ol>
      </nav>
      <h1 className={s.title}>
        <MathText text={topic.title} />
      </h1>
      <p className={s.lede}>{topic.doc.narration?.summary}</p>
      <p className={s.rowMeta} style={{ marginTop: 12 }}>
        <StageMark stage={stageOf(topic, progress)} />
        <button
          type="button"
          className="btn-link"
          onClick={() => say(speakProgress(topic, progress))}
        >
          <Icon name="sound" />
          Say my progress
        </button>
      </p>

      <section className={s.section} aria-labelledby="goals-h">
        <h2 id="goals-h" className={s.h2}>
          What you will be able to do
        </h2>
        <ul className={s.goals}>
          {topic.objectives.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      </section>

      <section
        id="study"
        className={s.section}
        aria-labelledby="study-h"
        tabIndex={-1}
      >
        <h2 id="study-h" className={s.h2}>
          Study
        </h2>
        {/* The margin index numbers each paragraph; while reading aloud it marks the one being read. */}
        <ol className={s.study}>
          {topic.study.map((p, i) => (
            <li key={p} aria-current={reading === i ? "true" : undefined}>
              {p}
            </li>
          ))}
        </ol>
        <p className={s.row}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void toggleRead()}
            aria-pressed={reading !== null}
          >
            <Icon name={reading !== null ? "stop" : "sound"} />
            {reading !== null ? "Stop reading" : "Read it aloud"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!!progress?.studied}
            onClick={() => {
              progressStore().studied(topic.id);
              say("Marked as studied.");
            }}
          >
            {progress?.studied ? (
              <span className="confirmed">
                <Icon name="check" />
                Studied
              </span>
            ) : (
              "Mark as studied"
            )}
          </button>
        </p>
      </section>

      <section
        id="practice"
        className={s.section}
        aria-labelledby="practice-h"
        tabIndex={-1}
      >
        <h2 id="practice-h" ref={practiceHead} className={s.h2} tabIndex={-1}>
          {task ? "Practice" : "Explore the diagram"}
        </h2>
        {task ? (
          <p className={s.row}>
            <button
              type="button"
              className="btn-link"
              onClick={() => open(null)}
            >
              Back to exploring
            </button>
            {changedValues && (
              <span className={s.muted}>
                Practice uses the lesson&apos;s own values. Yours come back when
                you return to exploring.
              </span>
            )}
          </p>
        ) : (
          suggestion && <p className={s.suggest}>{suggestion}</p>
        )}
        <DiagramLab
          key={task ? task.id : "explore"}
          doc={topic.doc}
          source={{ kind: "topic", id: topic.id }}
          embed={{ topic: topic.id }}
          task={task?.task}
          taskLabel={
            task
              ? `Practice task ${openIndex + 1} of ${topic.practice.length}`
              : undefined
          }
          practice={task ? { id: task.id, rung } : undefined}
          onSubmit={task ? submit : undefined}
          initialValues={task ? undefined : (mine ?? undefined)}
          onValues={task ? undefined : setMine}
          actions={
            task && (
              <div className={s.hintBox}>
                {rung < 3 ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={askHint}
                  >
                    Hint {rung + 1}
                  </button>
                ) : (
                  <span className={s.muted}>All three hints asked.</span>
                )}
                {hints.length > 0 && (
                  <ol className={s.hints} aria-label="Hints you asked for">
                    {hints.map((h) => (
                      <li key={h.rung}>
                        <strong>Hint {h.rung}:</strong> {h.text}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )
          }
        />

        <h3 className={s.h3} style={{ marginTop: 32 }}>
          Practice tasks
        </h3>
        <p className={s.muted}>
          A task is mastered at 80 or more without hints.{" "}
          {membership
            ? `Your results also go to your class, ${membership.classTitle}.`
            : "Your results stay on this device."}
        </p>
        <ol className={s.rows}>
          {topic.practice.map((p, i) => {
            const record = progress?.practice[p.id];
            const here = step.kind === "practice" && step.index === i;
            return (
              <li
                key={p.id}
                className={s.task}
                data-open={task?.id === p.id || undefined}
              >
                <p className={s.rowTitle}>
                  {i + 1}. {p.task.prompt}
                  {here && <span className={s.marker}>Continue here</span>}
                </p>
                <p className={s.rowMeta}>
                  {record
                    ? `Best ${record.best}, without hints ${record.bestUnaided}, ${record.attempts} attempt${record.attempts === 1 ? "" : "s"}.`
                    : "Not tried yet."}{" "}
                  {isMastered(record) ? "Mastered." : ""}
                </p>
                <p className={s.row}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => open(p.id)}
                    {...named(
                      record ? "Practise again" : "Practise",
                      `task ${i + 1}`,
                    )}
                  />
                </p>
              </li>
            );
          })}
        </ol>
        {topic.practice.length === 0 && (
          <p className={s.muted}>
            This topic has no practice yet. Keep the study notes, then try{" "}
            {next ? (
              <Link href={`/learn/${next.id}`}>
                <MathText text={next.title} />
              </Link>
            ) : (
              <Link href="/learn">another topic</Link>
            )}
            .
          </p>
        )}
      </section>

      <nav className={s.pager} aria-label="Topics in this subject">
        {prev ? (
          <Link href={`/learn/${prev.id}`} rel="prev">
            <small>Previous topic</small>
            <MathText text={prev.title} />
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/learn/${next.id}`} rel="next">
            <small>Next topic</small>
            <MathText text={next.title} />
          </Link>
        ) : (
          <Link href="/learn">
            <small>Back</small>
            All topics
          </Link>
        )}
      </nav>
    </main>
  );
}
