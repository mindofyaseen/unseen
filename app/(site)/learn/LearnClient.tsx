"use client";

import { MathText } from "@/components/ui/MathText";
import { PAGES } from "@/components/page/pages";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { nextStep, stageOf } from "@unseen/curriculum/mastery";
import { useMembership, useProgress } from "@/components/learn/learner";
import { SaveLevel } from "@/components/learn/SaveLevel";
import { STAGE_TEXT, TopicRow } from "@/components/learn/Rows";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { useVoiceSettings } from "@/components/settings/voice";
import {
  ENDING_TEXT,
  listen,
  useCanListen,
  type Listening,
} from "@/components/speak/recognition";
import { Icon } from "@/components/ui/Icon";
import s from "@/components/page/paper.module.css";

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

/**
 * Reads the filters in the address, apart from the page. The page is made in advance and cannot know them:
 * if it asked for them itself, it would be empty until the scripts run.
 */
function Filters({ onRead }: { onRead: (filters: string) => void }) {
  const filters = useSearchParams().toString();
  useLayoutEffect(() => onRead(filters), [filters, onRead]);
  return null;
}

/**
 * Learn (design plan, "09 Learn"): the place the learner left off first, then Level, Subject and
 * Search in one strip, the count said once, and a plain list of topics, each with its stage in words
 * and one action. The filters live in the URL, so Back restores them.
 */
export function LearnClient({ levels }: { levels: LearnLevel[] }) {
  /** The address's own, or null while nobody has read them: then every topic is here. */
  const [filters, setFilters] = useState<string | null>(null);
  const query = new URLSearchParams(filters ?? "");
  const progress = useProgress();
  const membership = useMembership();
  const settings = useVoiceSettings();
  const { regions, settle } = useSpeaker();
  const level = query.get("level") ?? "";
  const subject = query.get("subject") ?? "";
  const q = query.get("q") ?? "";
  /** What was typed or said here, or null: then the box shows the address's phrase. */
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? q;
  const [found, setFound] = useState<{ q: string; ids: string[] } | null>(null);
  const canListen = useCanListen();
  const [listening, setListening] = useState(false);
  /** Why nothing was heard, beside the button that asked. */
  const [unheard, setUnheard] = useState("");
  const microphone = useRef<Listening | null>(null);

  const all = levels.flatMap((l) =>
    l.subjects.flatMap((sub) =>
      sub.topics.map((t) => ({ ...t, level: l.id, subject: sub.id })),
    ),
  );
  const byId = new Map(all.map((t) => [t.id, t]));
  const subjects = [
    ...new Map(
      levels.flatMap((l) =>
        l.subjects.map((sub) => [sub.id, sub.title] as const),
      ),
    ).entries(),
  ];

  /** Change one filter in the URL; the list and the count follow. */
  function set(key: "level" | "subject" | "q", value: string) {
    const next = new URLSearchParams(filters ?? "");
    if (value) next.set(key, value);
    else next.delete(key);
    // The native history call keeps useSearchParams in step without a navigation, so the page is not
    // rendered again and focus stays on the list a screen reader user just changed.
    window.history.replaceState(null, "", `/learn${next.size ? `?${next}` : ""}`);
  }

  // The matcher needs the whole curriculum, so it loads with the first search (typed, spoken or Urdu).
  async function search(phrase: string) {
    setTyped(phrase);
    set("q", phrase.trim());
    if (!phrase.trim()) return setFound(null);
    const { matchTopics } = await import("@unseen/curriculum");
    setFound({
      q: phrase.trim(),
      ids: matchTopics(phrase, 12).map((m) => m.topic.id),
    });
  }

  function speakSearch() {
    if (microphone.current) return microphone.current.stop();
    setUnheard("");
    microphone.current = listen({
      language: settings.speechLanguage,
      onLive: () => setListening(true),
      onWords: setTyped,
      onEnd: (ending) => {
        microphone.current = null;
        setListening(false);
        if (ending.kind === "heard") void search(ending.guesses[0]!);
        else if (ending.kind !== "stopped")
          setUnheard(ENDING_TEXT[ending.kind]);
      },
    });
  }

  // A search phrase from the URL (Back, a shared link) runs once the matcher has loaded.
  useEffect(() => {
    if (!q || found?.q === q) return;
    let live = true;
    void import("@unseen/curriculum").then(({ matchTopics }) => {
      if (live) setFound({ q, ids: matchTopics(q, 12).map((m) => m.topic.id) });
    });
    return () => {
      live = false;
    };
  }, [q, found?.q]);

  const searched =
    q && found?.q === q
      ? found.ids.map((id) => byId.get(id)).filter((t) => t !== undefined)
      : null;
  const visible = (searched ?? all).filter(
    (t) => (!level || t.level === level) && (!subject || t.subject === subject),
  );

  // The number of matching topics is said once, after the filters settle (not on arrival).
  const filterKey = `${level}|${subject}|${searched ? q : ""}`;
  const counted = useRef<string | null>(null);
  useEffect(() => {
    if (filters === null) return;
    const before = counted.current;
    counted.current = filterKey;
    if (before === null || before === filterKey) return;
    const n = visible.length;
    settle(
      n
        ? `${n} topic${n === 1 ? "" : "s"}.`
        : "No topic matches. Try another word, or clear the filters.",
    );
  }, [filters, filterKey, visible.length, settle]);

  // Continue: the first topic started and not yet mastered, in curriculum order.
  const resume = all.find((t) =>
    ["studied", "practising"].includes(stageOf(t, progress[t.id])),
  );
  const step = resume ? nextStep(resume, progress[resume.id]) : null;
  const first = all[0];

  const row = (t: (typeof all)[number]) => (
    <TopicRow
      key={t.id}
      id={t.id}
      title={t.title}
      stage={stageOf(t, progress[t.id])}
      detail={`${t.practice.length} practice task${t.practice.length === 1 ? "" : "s"}`}
    />
  );

  return (
    <main id="main" className={s.main}>
      <Suspense>
        <Filters onRead={setFilters} />
      </Suspense>
      {regions}
      <h1 className={s.title}>{PAGES.learn.title}</h1>
      <p className={s.lede}>
        {all.length} topics from grade 9 to first-year university. Listen to the
        idea, explore its diagram, then practise.
      </p>

      {resume && step ? (
        <section className={s.resume} aria-labelledby="resume-h">
          <h2 id="resume-h" className={s.h3}>
            Continue where I left off
          </h2>
          <p>
            <MathText text={resume.title} />:{" "}
            {STAGE_TEXT[stageOf(resume, progress[resume.id])]}
            {step.kind === "practice"
              ? `, practice task ${step.index + 1} of ${resume.practice.length}`
              : ""}
            .
          </p>
          <p className={s.row}>
            <Link
              href={`/learn/${resume.id}${step.kind === "practice" ? "#practice" : "#study"}`}
              className="btn btn-primary"
            >
              <Icon name="play" />
              Continue <MathText text={resume.title} />
            </Link>
          </p>
        </section>
      ) : (
        first && (
          <section className={s.resume} aria-labelledby="resume-h">
            <h2 id="resume-h" className={s.h3}>
              Choose your level
            </h2>
            <p>
              New here? Choose a level below, or begin with{" "}
              <MathText text={first.title} />.
            </p>
            <p className={s.row}>
              <Link href={`/learn/${first.id}`} className="btn btn-primary">
                <Icon name="play" />
                Start <MathText text={first.title} />
              </Link>
            </p>
          </section>
        )
      )}
      {membership && (
        <p className={s.muted} style={{ marginTop: 12 }}>
          Your class: <Link href="/learn/class">{membership.classTitle}</Link>
        </p>
      )}

      <search className={s.filters} aria-label="Find a topic">
        <label className={s.field}>
          Level
          <select value={level} onChange={(e) => set("level", e.target.value)}>
            <option value="">All levels</option>
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Subject
          <select
            value={subject}
            onChange={(e) => set("subject", e.target.value)}
          >
            <option value="">All subjects</option>
            {subjects.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <div className={s.field}>
          <label htmlFor="topic-search">Search topics</label>
          <div className={s.searchRow}>
            <input
              id="topic-search"
              type="search"
              value={text}
              onChange={(e) => void search(e.target.value)}
              autoComplete="off"
              placeholder="grade 11 hyperbola, Ohm's law"
            />
            {canListen && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={speakSearch}
                aria-pressed={listening}
                aria-label={
                  listening ? "Listening for a topic" : "Search by voice"
                }
              >
                <Icon name="mic" />
              </button>
            )}
          </div>
        </div>
      </search>
      {unheard && (
        <p className={s.muted} role="status">
          {unheard}
        </p>
      )}
      <p className={s.count}>
        {visible.length} topic{visible.length === 1 ? "" : "s"}
        {q ? ` for "${q}"` : ""}
        {(level || subject || q) && (
          <>
            {" "}
            <button
              type="button"
              className="btn-link"
              onClick={() => {
                setTyped("");
                setFound(null);
                window.history.replaceState(null, "", "/learn");
              }}
            >
              Clear filters
            </button>
          </>
        )}
      </p>

      {searched || level || subject ? (
        <ol className={s.rows} aria-label="Topics">
          {visible.map(row)}
        </ol>
      ) : (
        levels.map((l) => (
          <section
            key={l.id}
            className={`${s.section} ${s.ruled}`}
            aria-labelledby={`level-${l.id}`}
          >
            <div className={s.levelHead}>
              <h2 id={`level-${l.id}`} className={s.h2}>
                {l.title}
              </h2>
              <SaveLevel
                levelTitle={l.title}
                topics={l.subjects.flatMap((sub) => sub.topics)}
              />
            </div>
            {l.subjects.map((sub) => (
              <div key={sub.id}>
                <h3 className={s.subjectHead}>{sub.title}</h3>
                <ol className={s.rows}>
                  {sub.topics.map((t) =>
                    row({ ...t, level: l.id, subject: sub.id }),
                  )}
                </ol>
              </div>
            ))}
          </section>
        ))
      )}
    </main>
  );
}
