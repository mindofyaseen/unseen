"use client";

import Link from "next/link";
import type { RefObject } from "react";
import s from "../lab/v2.module.css";
import { LIMIT_MS, spokenDuration, type Best, type Session, type TaskId } from "./session";

export const TASK_LIST: readonly { id: TaskId; title: string; about: string }[] = [
  { id: "curve", title: "Find the lowest point of a curve by ear", about: "A curve plays as sound in the Lab. Find its lowest point and type its coordinates in an answer box." },
  { id: "cloud", title: "Build a tiny website in the cloud by ear", about: "Five spoken steps put a small website online. You use only the keyboard." },
  { id: "reading", title: "Answer a question from a page read aloud", about: "A short passage is read one sentence at a time and Space repeats a sentence. Then you answer one question." },
];

const titleOf = (id: TaskId | null) => TASK_LIST.find((t) => t.id === id)?.title ?? "";

/** General true statements only: no invented numbers. */
export const FACTS: readonly string[] = [
  "Most diagrams, graphs and maps in school books are drawn for eyes. A blind student needs them as sound, touch or words.",
  "A screen reader reads text aloud, but it cannot read a picture unless someone has described it.",
  "A blind student often waits for a teacher or helper to turn a printed page or a picture into a form they can use.",
  "Listening takes memory: a sighted reader can glance back at a line, while a listener has to ask for it again.",
];

interface IntroProps {
  voice: boolean;
  setVoice: (v: boolean) => void;
  best: Best;
  start: (id: TaskId) => void;
}

/** What will happen, in sighted mode, and the three tasks to choose from. */
export function LightsIntro({ voice, setVoice, best, start }: IntroProps) {
  return (
    <>
      <h1>Lights Out</h1>
      <p>
        Spend {LIMIT_MS / 60_000} minutes in a blind student&apos;s place. Choose a task. The screen goes dark and the
        task is spoken. You work with the keyboard and your ears only.
      </p>
      <p className={s.badge}>Use headphones.</p>
      <section aria-labelledby="lo-how" className={s.panel}>
        <h2 id="lo-how">What will happen</h2>
        <ul>
          <li>The screen goes black. Only a Stop and turn the lights on button stays on screen.</li>
          <li>You hear what to do. Press Tab to move between controls and Enter to press them.</li>
          <li>You hear a calm note when one minute is left and again at ten seconds.</li>
          <li>Press Escape or the Stop button at any time. Then you see how it went.</li>
          <li>Nothing is sent to a server. Your best time stays in this browser only.</li>
        </ul>
        <div className={s.row}>
          <input id="lo-voice" type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} />
          <label htmlFor="lo-voice">Speak with the browser voice. Turn this off if you use your own screen reader.</label>
        </div>
      </section>
      <section aria-labelledby="lo-choose">
        <h2 id="lo-choose">Choose a task</h2>
        <ul>
          {TASK_LIST.map((t, i) => (
            <li key={t.id} className={s.panel}>
              <h3>
                {i + 1}. {t.title}
              </h3>
              <p>{t.about}</p>
              {best[t.id] !== undefined && <p>Your best time: {spokenDuration(best[t.id]!)}.</p>}
              <button type="button" onClick={() => start(t.id)}>
                Start task {i + 1} with the lights off
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

interface EndProps {
  session: Session;
  best: Best;
  headingRef: RefObject<HTMLHeadingElement | null>;
  again: () => void;
  retry: () => void;
}

const ENDING: Record<NonNullable<Session["ending"]>, string> = {
  solved: "Yes",
  stopped: "No, you stopped",
  "gave-up": "No, you gave up",
  time: "No, the time ran out",
};

/** The lights are back on: how it went, what a blind student meets every day and where to go next. */
export function LightsEnd({ session, best, headingRef, again, retry }: EndProps) {
  const t = session.task;
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>
        Lights back on
      </h1>
      <section aria-labelledby="lo-result" className={s.panel}>
        <h2 id="lo-result">{titleOf(t)}</h2>
        <dl>
          <dt>Solved</dt>
          <dd>{session.ending ? ENDING[session.ending] : "No"}</dd>
          <dt>Time taken</dt>
          <dd>{spokenDuration(session.elapsedMs)}</dd>
          <dt>Wrong tries</dt>
          <dd>{session.tries}</dd>
          {t && best[t] !== undefined && (
            <>
              <dt>Your best time</dt>
              <dd>{spokenDuration(best[t]!)}</dd>
            </>
          )}
        </dl>
      </section>
      <section aria-labelledby="lo-facts" className={s.panel}>
        <h2 id="lo-facts">What a blind student does every day</h2>
        <ul>
          {FACTS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p>Unseen turns these tasks into sound, so the same lesson works for every student.</p>
        <ul>
          <li><Link href="/explore">Explore diagrams by sound</Link></li>
          <li><Link href="/v2/cloud">Learn the cloud by ear</Link></li>
          <li><Link href="/v2/reader">Read a page aloud with the reader</Link></li>
        </ul>
      </section>
      <div className={s.buttons}>
        <button type="button" onClick={again}>Try another task</button>
        {t && <button type="button" onClick={retry}>Try this task again</button>}
      </div>
    </>
  );
}
