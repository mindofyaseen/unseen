"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { hintFor } from "@unseen/curriculum/hints";
import { isMastered, nextStep, speakProgress, stageOf } from "@unseen/curriculum/mastery";
import type { Topic } from "@unseen/curriculum/types";
import { SpeechBridge, type ToneFrame } from "@unseen/engine";
import StageView from "@/components/stage/StageView";
import { useStage } from "@/components/stage/Stage";
import PlateFallback from "@/components/stage/PlateFallback";
import StageHud from "@/components/hud/StageHud";
import TaskRunner from "@/components/learn/TaskRunner";
import { progressStore, studentToken, useMembership, useProgress } from "@/components/learn/learner";
import { slopeOf } from "@/scenes/world/acoustics";
import type { Telemetry } from "@/scenes/world/World";

const TouchLightPlate = dynamic(() => import("@/scenes/world/TouchLightPlate"), { ssr: false });

/**
 * One curriculum topic (F39, F40): what the student will be able to do, the study script (read on
 * screen or aloud), the diagram as a 3D printable relief that lights up where the cursor is, and
 * the practice tasks, graded by the engine. Progress stays in this browser; a student in a study
 * class also sends each result to the server, which grades it again and keeps the best for the
 * teacher.
 */
type TopicLink = { id: string; title: string } | null;

export default function TopicClient({
  topic,
  index,
  levelTitle,
  subjectTitle,
  prev,
  next,
}: {
  topic: Topic;
  /** Place of the topic within its subject, from 0. */
  index: number;
  levelTitle: string;
  subjectTitle: string;
  prev: TopicLink;
  next: TopicLink;
}) {
  const id = topic.id;
  const { reducedMotion } = useStage();
  const all = useProgress();
  const progress = all[id];
  const membership = useMembership();
  const stage = stageOf(topic, progress);
  const step = nextStep(topic, progress);
  const [current, setCurrent] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const level = useRef(0);
  const tone = useRef<ToneFrame | null>(null);
  const reader = useRef<SpeechBridge | null>(null);
  const readout = useRef<((t: Telemetry) => void) | null>(null);
  const motion = useRef<{ last: [number, number] | null; slope: number }>({ last: null, slope: 0 });
  const register = useCallback((write: ((t: Telemetry) => void) | null) => {
    readout.current = write;
  }, []);

  useEffect(() => () => reader.current?.detach(), []);


  async function readAloud() {
    if (reading) {
      reader.current?.detach();
      reader.current = null;
      setReading(false);
      return;
    }
    const bridge = new SpeechBridge({ mode: "voice" });
    reader.current = bridge;
    setReading(true);
    for (const paragraph of topic.study) {
      if (reader.current !== bridge) return;
      await bridge.speak(paragraph, "polite");
    }
    if (reader.current === bridge) {
      setReading(false);
      progressStore().studied(id);
    }
  }

  const onCursor = useCallback(
    (p: [number, number] | null) => {
      setCursor(p);
      const m = motion.current;
      if (p && m.last) m.slope = slopeOf(m.last, p, topic.doc.space) ?? m.slope;
      m.last = p;
    },
    [topic.doc.space],
  );
  const onTone = useCallback((t: ToneFrame | null, gain: number) => {
    tone.current = t;
    level.current = gain;
    const m = motion.current;
    if (t && m.last) readout.current?.({ hz: t.hz, x: m.last[0], y: m.last[1], slope: m.slope });
  }, []);

  return (
    <main id="main" className="topic-main">
      <nav aria-label="Breadcrumb" className="crumbs">
        <ol>
          <li>
            <Link href="/learn">Learn</Link>
          </li>
          <li>
            {levelTitle}, {subjectTitle}
          </li>
        </ol>
      </nav>

      <section className="topic-hero" aria-labelledby="topic-title">
        <p className="eyebrow">
          <span aria-hidden="true">[{String(index + 1).padStart(2, "0")}]</span> {subjectTitle}
        </p>
        <h1 id="topic-title" className="display">
          {topic.title}
        </h1>
        <p className="lede">{topic.doc.narration?.summary}</p>
        <p className="topic-status">
          {speakProgress(topic, progress)}
        </p>
        <p className="home-actions">
          <a href={step.kind === "practice" ? "#practice" : "#study"} className="btn btn-primary" data-magnetic>
            {step.kind === "study" ? "Start with the study script" : step.kind === "practice" ? `Go to practice task ${step.index + 1}` : "Practise again"}
          </a>
          <Link href={`/reference/explore?topic=${topic.id}`} className="btn btn-ghost" data-magnetic>
            Open the diagram in the full lab
          </Link>
        </p>
      </section>

      <div className="world-plate-wrap topic-plate">
        <StageView className="world-plate" fallback={<PlateFallback doc={topic.doc} />}>
          <TouchLightPlate doc={topic.doc} cursor={cursor} level={level} tone={tone} reducedMotion={reducedMotion} />
        </StageView>
        <StageHud active={null} titles={[]} label={`Relief plate / ${subjectTitle}`} title={topic.title} register={register} />
      </div>

      <div className="topic-body">
        <section className="topic-section" aria-labelledby="goals-title">
          <h2 id="goals-title">
            <span className="section-index" aria-hidden="true">
              01
            </span>
            What you will be able to do
          </h2>
          <ul className="topic-goals">
            {topic.objectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </section>

        <section id="study" className="topic-section" aria-labelledby="study-title" tabIndex={-1}>
          <h2 id="study-title">
            <span className="section-index" aria-hidden="true">
              02
            </span>
            Study
          </h2>
          <ol className="topic-study">
            {topic.study.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
          <p className="runner-actions">
            <button type="button" className="btn btn-ghost" onClick={() => void readAloud()} aria-pressed={reading} data-magnetic>
              {reading ? "Stop reading" : "Read it aloud"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => progressStore().studied(id)} disabled={!!progress?.studied}>
              {progress?.studied ? "Studied" : "Mark as studied"}
            </button>
          </p>
        </section>

        <section id="practice" className="topic-section" aria-labelledby="practice-title" tabIndex={-1}>
          <h2 id="practice-title">
            <span className="section-index" aria-hidden="true">
              03
            </span>
            Practice
          </h2>
          <p className="topic-note">
            Each task is graded by the engine. A task is mastered at 80 or more without hints.{" "}
            {membership ? `Your results also go to your class, ${membership.classTitle}.` : "Your results stay in this browser."}
          </p>
          <ol className="practice-list">
            {topic.practice.map((p, i) => {
              const record = progress?.practice[p.id];
              const label = `Practice task ${i + 1} of ${topic.practice.length}`;
              return (
                <li key={p.id} className={current === i ? "practice-item is-open" : "practice-item"}>
                  <h3>
                    <span className="section-index" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {p.task.prompt}
                  </h3>
                  <p className="practice-record">
                    {record ? `Best ${record.best}, without hints ${record.bestUnaided}, ${record.attempts} attempt${record.attempts === 1 ? "" : "s"}.` : "Not tried yet."}{" "}
                    {isMastered(record) ? "Mastered." : ""}
                  </p>
                  {current === i ? (
                    <TaskRunner
                      key={p.id}
                      doc={topic.doc}
                      task={p.task}
                      label={label}
                      hint={(rung) => hintFor(topic, p, rung).text}
                      onCursor={onCursor}
                      onTone={onTone}
                      onSubmit={async ({ answer, grade, hintsUsed }) => {
                        let result = grade;
                        const token = studentToken();
                        if (token) {
                          const res = await fetch(`/api/curriculum/${topic.id}/practice/${p.id}`, {
                            method: "POST",
                            headers: { "content-type": "application/json", "x-student-token": token },
                            body: JSON.stringify({ answer, hintsUsed }),
                          }).catch(() => null);
                          const body = (await res?.json().catch(() => null)) as { grade?: typeof grade } | null;
                          if (res?.ok && body?.grade) result = body.grade;
                        }
                        const after = progressStore().attempt(topic.id, p.id, result.score, hintsUsed);
                        const mastered = isMastered(after.practice[p.id]);
                        return {
                          say: `${result.summary}${hintsUsed ? ` You used ${hintsUsed} hint${hintsUsed === 1 ? "" : "s"}, so this attempt does not count toward mastery.` : ""}${mastered ? " Task mastered." : ""}`,
                          grade: result,
                        };
                      }}
                    />
                  ) : (
                    <p className="runner-actions">
                      <button type="button" className="btn btn-ghost" onClick={() => setCurrent(i)} data-magnetic>
                        {record ? "Practise again" : "Practise"}
                      </button>
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
          {stage === "mastered" && <p className="topic-note">Every task here is mastered. Well done.</p>}
        </section>

        <nav className="topic-pager" aria-label="Topics in this subject">
          {prev ? (
            <Link href={`/learn/${prev.id}`} rel="prev">
              <span className="eyebrow">Previous</span> {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link href={`/learn/${next.id}`} rel="next">
              <span className="eyebrow">Next</span> {next.title}
            </Link>
          ) : (
            <Link href="/learn">
              <span className="eyebrow">Back</span> All topics
            </Link>
          )}
        </nav>
      </div>
    </main>
  );
}
