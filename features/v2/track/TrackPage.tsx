"use client";

import { useEffect, useRef, useState } from "react";
import { NOTICE, progress, retention } from "@/core/v2/cloud/track";
import s from "../lab/v2.module.css";
import { useTrack } from "./useTrack";

const pct = (x: number | null) => (x === null ? "None yet" : `${Math.round(x * 100)} percent`);

/** The cloud career practice track: spaced questions, a guess before each reveal, progress by domain. */
export function TrackPage() {
  const t = useTrack();
  const [choice, setChoice] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const q = t.current;

  useEffect(() => {
    if (t.phase === "question") {
      // A new question starts with no choice; the guess belongs to the question before.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setChoice(null);
      heading.current?.focus();
    }
    if (t.phase === "revealed") nextBtn.current?.focus();
  }, [t.phase, t.index]);

  return (
    <main id="main" className={s.page}>
      <h1>Cloud practice track</h1>
      <p>
        <strong>{NOTICE}</strong>
      </p>
      <p>Each session gives you up to 5 questions. Make your guess first, then hear the answer and why. Questions you miss come back sooner.</p>
      {(t.phase === "intro" || t.phase === "done") && (
        <div className={s.row}>
          {t.phase === "intro" ? <button onClick={t.start}>Start a session</button> : <button onClick={t.newSession}>New session</button>}
        </div>
      )}
      {q && (t.phase === "question" || t.phase === "revealed") && (
        <section aria-labelledby="track-q" className={s.panel}>
          <h2 id="track-q" ref={heading} tabIndex={-1}>
            Question {t.index + 1} of {t.queue.length}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              t.guess(choice);
            }}
          >
            <fieldset disabled={t.phase === "revealed"}>
              <legend>{q.question}</legend>
              {q.choices.map((c, i) => (
                <div key={c} className={s.row}>
                  <input type="radio" id={`track-c${i}`} name="track-choice" checked={choice === i} onChange={() => setChoice(i)} />
                  <label htmlFor={`track-c${i}`}>{c}</label>
                </div>
              ))}
            </fieldset>
            {t.phase === "question" && (
              <div className={s.row}>
                <button type="submit">My guess</button>
              </div>
            )}
          </form>
          {t.phase === "revealed" && t.result && (
            <>
              <p>{t.result.say}</p>
              <div className={s.row}>
                <button ref={nextBtn} onClick={t.next}>{t.index + 1 >= t.queue.length ? "Finish session" : "Next question"}</button>
              </div>
            </>
          )}
        </section>
      )}
      {t.phase === "done" && <Progress track={t.track} />}
      <p aria-live="polite" role="status" className={s.sr}>{t.said}</p>
    </main>
  );
}

function Progress({ track }: { track: Parameters<typeof progress>[0] }) {
  const rows = progress(track);
  return (
    <section aria-labelledby="track-p" className={s.panel}>
      <h2 id="track-p">Your progress</h2>
      <div className={s.scroll}>
        <table>
          <caption>Progress by exam domain, session {track.session}</caption>
          <thead>
            <tr>
              <th scope="col">Domain</th>
              <th scope="col">Tried</th>
              <th scope="col">Mastered</th>
              <th scope="col">Right</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.domain}>
                <th scope="row">{r.label}</th>
                <td>{r.seen} of {r.total}</td>
                <td>{r.mastered}</td>
                <td>{pct(r.accuracy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul>
        {retention(track).say.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
