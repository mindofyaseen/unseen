"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { practiceById, spokenTimeLeft, topicById } from "@unseen/curriculum";
import TaskRunner from "@/components/learn/TaskRunner";
import { clockText } from "@/components/learn/clock";
import { studentToken, useMembership } from "@/components/learn/learner";
import type { StudentTest } from "../../ClassClient";

interface Item {
  topicId: string;
  practiceId: string;
  title: string;
  prompt: string;
  answered: boolean;
}

interface Summary {
  answered: number;
  of: number;
  score: number;
  say: string;
}

/** Minutes left at which the time is announced without being asked. */
const ANNOUNCE_AT = [10, 5, 1];

/**
 * Taking a test (F47, ADR-034). The time starts only when the student presses Start; the server
 * fixes the deadline then, with the class's extra time share already added. Each task is worked
 * like practice but with no hints, and answers can be changed until the deadline. The time left
 * is shown, spoken on request (I key or the button) and announced at 10, 5 and 1 minutes. Scores
 * are told only when the student hands in or the time is up.
 */
export default function TestClient({ id }: { id: string }) {
  const membership = useMembership();
  const [info, setInfo] = useState<StudentTest | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<number | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState("");
  const announced = useRef(new Set<number>());
  // Clear first, so the same words twice in a row are still announced.
  const say = useCallback((text: string) => {
    setAnnounce("");
    window.setTimeout(() => setAnnounce(text), 60);
  }, []);

  const post = useCallback(
    async (body: object) => {
      const token = studentToken();
      if (!token) return null;
      const res = await fetch(`/api/study/tests/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-student-token": token },
        body: JSON.stringify(body),
      }).catch(() => null);
      const json = (await res?.json().catch(() => null)) as Record<string, unknown> | null;
      return { ok: !!res?.ok, status: res?.status ?? 0, body: json };
    },
    [id],
  );

  const finish = useCallback(async () => {
    setBusy(true);
    const r = await post({ op: "finish" });
    setBusy(false);
    if (!r?.ok || !r.body?.summary) {
      setError("The test could not be handed in. Check the connection and try again.");
      return;
    }
    setSummary(r.body.summary as Summary);
    setScores((r.body.scores as Record<string, number>) ?? {});
    setOpen(null);
    setConfirming(false);
    say((r.body.summary as Summary).say);
  }, [post, say]);

  // What the test is, before the clock starts.
  useEffect(() => {
    const token = membership?.token;
    if (!token) return;
    let live = true;
    void (async () => {
      const res = await fetch("/api/study/tests", { headers: { "x-student-token": token }, cache: "no-store" }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { tests?: StudentTest[] } | null;
      if (!live) return;
      const t = body?.tests?.find((x) => x.id === id) ?? null;
      setInfo(t);
      if (!t) setError("This test is not in your class.");
      else if (t.status === "done") void finish();
    })();
    return () => {
      live = false;
    };
  }, [membership?.token, id, finish]);

  // The clock: a tick every second while the test runs, announcements at set minutes, and a
  // hand in when the time is up.
  useEffect(() => {
    if (deadline === null || summary) return;
    const timer = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const left = deadline - t;
      for (const m of ANNOUNCE_AT) {
        if (left <= m * 60_000 && left > (m - 1) * 60_000 && !announced.current.has(m)) {
          announced.current.add(m);
          say(spokenTimeLeft(left));
        }
      }
      if (left <= 0) {
        window.clearInterval(timer);
        say("Time is up. Your answers are handed in.");
        void finish();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, summary, finish, say]);

  async function start() {
    setBusy(true);
    setError("");
    const r = await post({ op: "start" });
    setBusy(false);
    if (!r?.ok) {
      setError(r?.body?.error === "test_closed" ? "Your teacher has closed this test." : "The test could not start. Please try again.");
      return;
    }
    const test = r.body!.test as StudentTest;
    const list = r.body!.items as Item[];
    if (!test.deadline) return;
    // Trust the server's remaining time over this device's clock.
    setDeadline(Date.now() + (test.msLeft ?? 0));
    setItems(list);
    setInfo(test);
    say(`The test has started. ${list.length} tasks. ${spokenTimeLeft(test.msLeft ?? 0)}`);
  }

  const sayTime = useCallback(() => {
    if (deadline !== null) say(`${spokenTimeLeft(deadline - Date.now())} ${items?.filter((i) => i.answered).length ?? 0} of ${items?.length ?? 0} answered.`);
  }, [deadline, items, say]);

  // I anywhere on the page, task areas included (the engine leaves I unused), says the time left
  // and how many tasks are answered; never while typing in a field.
  useEffect(() => {
    if (deadline === null || summary) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== "i" || e.ctrlKey || e.metaKey || e.altKey || el?.closest("input, textarea, select")) return;
      e.preventDefault();
      sayTime();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deadline, summary, sayTime]);

  const left = deadline === null ? null : deadline - now;
  const answered = items?.filter((i) => i.answered).length ?? 0;

  if (!membership) {
    return (
      <main id="main" className="class-main">
        <section className="class-hero">
          <h1 className="display">Join your class first</h1>
          <p className="lede">This test belongs to a study class. Join it with the code your teacher gave you.</p>
          <p className="home-actions">
            <Link href="/learn/class" className="btn btn-primary">
              Join a class
            </Link>
          </p>
        </section>
      </main>
    );
  }

  return (
    <main id="main" className="class-main">
      <div aria-live="assertive" className="sr-only">
        {announce}
      </div>
      <nav aria-label="Breadcrumb" className="crumbs">
        <ol>
          <li>
            <Link href="/learn">Learn</Link>
          </li>
          <li>
            <Link href="/learn/class">{membership.classTitle}</Link>
          </li>
          <li>Test</li>
        </ol>
      </nav>

      <section className="class-hero" aria-labelledby="test-title">
        <p className="eyebrow">
          <span aria-hidden="true">[T]</span> Accessible test
        </p>
        <h1 id="test-title" className="display">
          {info?.title ?? "Test"}
        </h1>
        {info && !items && !summary && (
          <>
            <p className="lede">
              {info.minutes} minutes plus {info.extraPct} percent extra time: {info.totalMinutes} minutes in all. The time starts when you press Start and does not stop. There
              are no hints. You can change an answer until the time is up; the last answer counts.
            </p>
            <p className="home-actions">
              <button type="button" className="btn btn-primary" onClick={() => void start()} disabled={busy || info.status === "closed"} data-magnetic>
                {info.status === "in_progress" ? "Continue the test" : "Start the test"}
              </button>
            </p>
          </>
        )}
      </section>

      {error && (
        <p role="alert" className="topic-note">
          {error}
        </p>
      )}

      {summary && (
        <section className="topic-section" aria-labelledby="result-title">
          <h2 id="result-title">
            <span className="section-index" aria-hidden="true">
              01
            </span>
            Your result
          </h2>
          <p className="test-clock">{summary.score} / 100</p>
          <p className="lede">{summary.say}</p>
          {items && (
            <ol className="practice-list">
              {items.map((it, i) => (
                <li key={it.practiceId} className="practice-item">
                  <h3>
                    {i + 1}. {it.prompt}
                  </h3>
                  <p className="practice-record">{scores[it.practiceId] === undefined ? "Not answered." : `Score ${scores[it.practiceId]}.`}</p>
                </li>
              ))}
            </ol>
          )}
          <p className="home-actions">
            <Link href="/learn/class" className="btn btn-ghost">
              Back to my class
            </Link>
          </p>
        </section>
      )}

      {items && !summary && left !== null && (
        <>
          <section className="topic-section" aria-labelledby="time-title">
            <h2 id="time-title">
              <span className="section-index" aria-hidden="true">
                01
              </span>
              Time left
            </h2>
            <p className="test-clock" aria-hidden="true">
              {clockText(left)}
            </p>
            <p className="topic-note">
              {answered} of {items.length} answered. Press I at any time, also inside a task, to hear the time left.
            </p>
            <p className="runner-actions">
              <button type="button" className="btn btn-ghost" onClick={sayTime}>
                Say the time left
              </button>
              {!confirming ? (
                <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)}>
                  Hand in
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => void finish()} disabled={busy}>
                    Yes, hand in now
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                    Keep working
                  </button>
                </>
              )}
            </p>
          </section>

          <section className="topic-section" aria-labelledby="tasks-title">
            <h2 id="tasks-title">
              <span className="section-index" aria-hidden="true">
                02
              </span>
              Tasks
            </h2>
            <ol className="practice-list">
              {items.map((it, i) => {
                const topic = topicById(it.topicId);
                const practice = topic && practiceById(topic, it.practiceId);
                const label = `Task ${i + 1} of ${items.length}, ${it.title}`;
                return (
                  <li key={it.practiceId} className={open === i ? "practice-item is-open" : "practice-item"}>
                    <h3>
                      <span className="section-index" aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {it.prompt}
                    </h3>
                    <p className="practice-record">
                      {it.title}. {it.answered ? "Answered; you can change it." : "Not answered yet."}
                    </p>
                    {topic && practice && open === i ? (
                      <TaskRunner
                        doc={topic.doc}
                        task={practice.task}
                        label={label}
                        submitLabel="Save this answer"
                        onSubmit={async ({ answer }) => {
                          const r = await post({ op: "answer", practiceId: it.practiceId, answer });
                          if (r?.status === 409) {
                            void finish();
                            return { say: "Time is up. Your answers are handed in." };
                          }
                          if (!r?.ok) return null;
                          setItems((list) => list?.map((x) => (x.practiceId === it.practiceId ? { ...x, answered: true } : x)) ?? null);
                          return { say: String(r.body?.say ?? "Answer saved.") };
                        }}
                      />
                    ) : (
                      <p className="runner-actions">
                        <button type="button" className="btn btn-ghost" onClick={() => setOpen(i)}>
                          {it.answered ? "Change the answer" : "Answer"}
                          <span className="sr-only">: task {i + 1}</span>
                        </button>
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      )}
    </main>
  );
}
