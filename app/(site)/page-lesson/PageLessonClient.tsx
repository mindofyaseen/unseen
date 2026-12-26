"use client";

import { KEPT_DAYS, keptFor } from "@/app/(site)/privacy/retention";
import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { named } from "@/components/ui/named";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PageLesson } from "@unseen/curriculum/page";
import { BudgetNotice } from "@/components/make/BudgetNotice";
import { errorWords, isBudget, needsPicture } from "@/components/make/errors";
import { JobReview } from "@/components/make/JobReview";
import {
  STAGE_WORDS,
  convert,
  readPage,
  uploadImage,
  type Job,
} from "@/components/make/pipeline";
import { SourcePicker, useSource } from "@/components/make/SourcePicker";
import { useReadAloud } from "@/components/make/useReadAloud";
import { useSpeaker } from "@/components/learn/useSpeaker";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { useMedia } from "@/components/ui/useMedia";
import s from "@/components/page/paper.module.css";
import m from "@/components/make/make.module.css";

const TIP =
  "Photograph the whole page straight on, in good light, so every line of text is sharp.";

type Figure = { state: RequestState; job: Job | null };

/**
 * Textbook page to lesson (design plan, "06 Page lesson"; F50). Upload a page photo and Read the page.
 * The page comes back as its title, a reading-order summary and the parts in order with a margin
 * index (a section picker on a phone). Previous, Repeat and Next sit under the current part; nothing
 * plays on scroll. Each diagram sits where the text placed it with Convert this diagram; its review
 * is the one Photo uses, with Back to this paragraph. The page ends with matching practice or Find a
 * topic.
 */
export function PageLessonClient() {
  const { regions, say } = useSpeaker();
  const phone = useMedia("(max-width: 767px)");
  const [source, choose] = useSource();
  const [state, setState] = useState<RequestState>(IDLE);
  const [budget, setBudget] = useState<string | null>(null);
  const [lesson, setLesson] = useState<{
    lesson: PageLesson;
    key: string;
  } | null>(null);
  const [figures, setFigures] = useState<Record<number, Figure>>({});
  const [seen, setSeen] = useState(0);
  const parts = lesson ? lesson.lesson.steps.map((p) => p.say) : [];
  const reader = useReadAloud(parts);
  const list = useRef<HTMLOListElement>(null);

  // The margin rule follows the part in view; it marks what is seen only, never what was read.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting)
            setSeen(Number((e.target as HTMLElement).dataset.index));
      },
      { rootMargin: "-40% 0px -55% 0px" },
    );
    for (const li of el.querySelectorAll("li[data-index]")) io.observe(li);
    return () => io.disconnect();
  }, [lesson]);

  async function read() {
    if (!source) return;
    setBudget(null);
    setLesson(null);
    setFigures({});
    try {
      setState({ kind: "pending", label: "Uploading the page" });
      const key = await uploadImage(source.file);
      setState({ kind: "pending", label: "Reading the page" });
      say("Reading the page. This takes about 20 seconds.");
      const l = await readPage<PageLesson>(key);
      setLesson({ lesson: l, key });
      reader.go(0);
      const summary = summaryOf(l);
      setState({ kind: "done", label: "Ready", detail: summary });
      say(`${l.title}. ${summary} Press Next to start.`);
      focusSoon(() => document.getElementById("lesson-h"));
    } catch (error) {
      const words = errorWords(
        error,
        "The page could not be read. Your photo is kept: read it again or take a sharper photo.",
      );
      if (isBudget(error)) {
        setState(IDLE);
        setBudget(words);
      } else
        setState({
          kind: "error",
          message: words,
          ...(needsPicture(error)
            ? {
                fix: { href: "#source-replace", label: "Choose another photo" },
              }
            : {}),
        });
      say(words);
    }
  }

  async function convertFigure(index: number) {
    if (!lesson) return;
    const set = (f: Figure) => setFigures((all) => ({ ...all, [index]: f }));
    set({
      state: { kind: "pending", label: `Converting diagram ${index + 1}` },
      job: null,
    });
    try {
      const job = await convert(
        lesson.key,
        lesson.lesson.diagrams[index]!.hint,
        (stage) =>
          set({
            state: {
              kind: "pending",
              label: `Diagram ${index + 1}: ${STAGE_WORDS[stage].toLowerCase()}`,
            },
            job: null,
          }),
      );
      set({
        state: {
          kind: "done",
          label: "Ready",
          detail: `Diagram ${index + 1} is ready below.`,
        },
        job,
      });
      say(`Diagram ${index + 1} is ready.`);
      focusSoon(() => document.getElementById(`figure-${index}-h`));
    } catch (error) {
      set({
        state: {
          kind: "error",
          message: errorWords(
            error,
            `Diagram ${index + 1} could not be converted. The text is still here; try again.`,
          ),
        },
        job: null,
      });
    }
  }

  /** Back from a figure's review to the paragraph that introduced it, at the same place in the reading. */
  function backTo(part: number) {
    reader.go(part);
    focusSoon(() => document.getElementById(`part-${part}`));
  }

  const l = lesson?.lesson;
  const current = l?.steps[reader.at];
  return (
    <main id="main" className={s.main}>
      {regions}
      <p className={s.eyebrow}>{PAGES.equation.title}</p>
      <h1 className={s.title}>{PAGES.pageLesson.title}</h1>
      <p className={s.lede}>
        Photograph a textbook page. Unseen reads it in order, says each equation
        in words and turns each diagram into one you can hear.
      </p>

      <section className={m.compose} aria-label="Your page">
        <SourcePicker
          what="page photo"
          tip={TIP}
          source={source}
          onChoose={choose}
          disabled={state.kind === "pending"}
          say={say}
        />
        <p className={s.muted}>
          Read the page sends the photo, made smaller, to Unseen&apos;s server,
          where an AI model reads it. The photo is deleted after{" "}
          {keptFor(KEPT_DAYS.picture)}. The words read from it are not kept.{" "}
          <Link href="/privacy#how-long">How the data is kept</Link>
        </p>
        <p className={s.row}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void read()}
            disabled={!source || state.kind === "pending"}
          >
            {state.kind === "pending" ? state.label : "Read the page"}
          </button>
        </p>
        <RequestStatus state={state} />
        {budget && <BudgetNotice message={budget} />}
      </section>

      {l && (
        <section className={s.section} aria-labelledby="lesson-h">
          <h2 id="lesson-h" tabIndex={-1} className={s.h2}>
            {l.title}
          </h2>
          <p className={s.muted}>{summaryOf(l)}</p>
          {l.diagrams.length > 0 && (
            <p className={s.row} aria-label="Go straight to a diagram">
              {l.steps.map((p, i) =>
                p.kind === "diagram" ? (
                  <button
                    key={i}
                    type="button"
                    className="btn-link"
                    onClick={() => backTo(i)}
                  >
                    Go to diagram {p.diagram + 1}
                  </button>
                ) : null,
              )}
            </p>
          )}

          {phone && (
            <label className={s.field}>
              Go to a part
              <select
                value={reader.at}
                onChange={(e) => backTo(Number(e.target.value))}
              >
                {l.steps.map((p, i) => (
                  <option key={i} value={i}>
                    {i + 1}.{" "}
                    {p.kind === "diagram"
                      ? `Diagram ${p.diagram + 1}`
                      : p.say.slice(0, 40)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className={m.reader} role="group" aria-label="Reading">
            <p className={s.muted}>
              Part {reader.at + 1} of {l.steps.length}
            </p>
            <p className={m.current}>{current?.say}</p>
            <p className={s.row}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={reader.previous}
                disabled={reader.at === 0}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={reader.repeat}
              >
                Repeat
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={reader.next}
                disabled={reader.at >= l.steps.length - 1}
              >
                Next
              </button>
            </p>
          </div>

          <ol
            ref={list}
            className={m.parts}
            aria-label="The page in reading order"
          >
            {l.steps.map((p, i) => {
              const fig = p.kind === "diagram" ? figures[p.diagram] : undefined;
              return (
                <li
                  key={i}
                  id={`part-${i}`}
                  tabIndex={-1}
                  data-index={i}
                  data-kind={p.kind}
                  aria-current={reader.at === i ? "step" : undefined}
                  data-seen={seen === i || undefined}
                >
                  {p.kind === "heading" ? (
                    <h3 className={s.h3}>{p.say}</h3>
                  ) : (
                    <p>{p.say}</p>
                  )}
                  {p.kind === "diagram" && (
                    <div
                      className={m.figureBox}
                      data-converting={
                        fig?.state.kind === "pending" || undefined
                      }
                    >
                      <p className={s.muted}>
                        Diagram {p.diagram + 1} of {l.diagrams.length}
                        {l.diagrams[p.diagram]?.where
                          ? `, ${l.diagrams[p.diagram]!.where}`
                          : ""}
                      </p>
                      {!fig?.job && (
                        <p className={s.row}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => void convertFigure(p.diagram)}
                            disabled={fig?.state.kind === "pending"}
                            {...named(
                              "Convert this diagram",
                              `diagram ${p.diagram + 1}`,
                            )}
                          />
                        </p>
                      )}
                      {fig && <RequestStatus state={fig.state} />}
                      {fig?.job && (
                        <JobReview
                          job={fig.job}
                          sourceUrl={source?.url ?? null}
                          sourceLabel="page photo"
                          headingId={`figure-${p.diagram}-h`}
                          back={
                            <button
                              type="button"
                              className="btn-link"
                              onClick={() => backTo(i)}
                            >
                              Back to this paragraph
                            </button>
                          }
                        />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {l.skippedDiagrams > 0 && (
            <p className={s.muted}>
              {l.skippedDiagrams} more diagram
              {l.skippedDiagrams === 1 ? " is" : "s are"} described in words
              only.
            </p>
          )}
          <p className={s.row}>
            {l.practice ? (
              <Link
                href={`/learn/${l.practice.topicId}#practice`}
                className="btn btn-primary"
              >
                Open matching practice: {l.practice.title}
              </Link>
            ) : (
              <Link
                href={`/learn?q=${encodeURIComponent(l.title)}`}
                className="btn btn-secondary"
              >
                Find a topic
              </Link>
            )}
          </p>
        </section>
      )}
    </main>
  );
}

function summaryOf(l: PageLesson): string {
  const n = l.diagrams.length;
  return `${l.steps.length} parts and ${n} diagram${n === 1 ? "" : "s"}, in reading order.`;
}
