"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { saveMembership, useMembership } from "@/components/learn/learner";

export interface StudentTest {
  id: string;
  title: string;
  minutes: number;
  extraPct: number;
  totalMinutes: number;
  status: "ready" | "in_progress" | "done" | "closed";
  deadline: string | null;
  msLeft: number | null;
}

interface MeTopic {
  topicId: string;
  title: string;
  stage: string;
  mastered: number;
  of: number;
}

const STATUS_TEXT: Record<StudentTest["status"], string> = { ready: "Ready to start", in_progress: "In progress", done: "Handed in", closed: "Closed" };

/**
 * A student's study class (F40, F47). Joining needs only the class code and a first name; the
 * class token stays in this browser. Once joined, the student sees their topics as the teacher
 * sees them and the class's tests. Leaving deletes the student's name and results at once.
 */
export default function ClassClient() {
  const membership = useMembership();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tests, setTests] = useState<StudentTest[] | null>(null);
  const [topics, setTopics] = useState<MeTopic[] | null>(null);
  const [leaving, setLeaving] = useState(false);
  const token = membership?.token ?? null;

  const load = useCallback(async (t: string) => {
    const headers = { "x-student-token": t };
    const [me, list] = await Promise.all([
      fetch("/api/study/me", { headers, cache: "no-store" }).catch(() => null),
      fetch("/api/study/tests", { headers, cache: "no-store" }).catch(() => null),
    ]);
    if (me?.status === 404) {
      // The teacher removed this student or deleted the class.
      saveMembership(null);
      setError("This browser is no longer in a class. Your teacher may have removed you; you can join again.");
      return;
    }
    const meBody = (await me?.json().catch(() => null)) as { topics?: MeTopic[] } | null;
    const listBody = (await list?.json().catch(() => null)) as { tests?: StudentTest[] } | null;
    setTopics(meBody?.topics ?? []);
    setTests(listBody?.tests ?? []);
  }, []);

  useEffect(() => {
    if (!token) return;
    let live = true;
    void (async () => {
      if (live) await load(token);
    })();
    return () => {
      live = false;
    };
  }, [token, load]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const clean = code.trim().toUpperCase();
    const res = await fetch(`/api/study-classes/${encodeURIComponent(clean)}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ firstName: name.trim() }),
    }).catch(() => null);
    setBusy(false);
    const body = (await res?.json().catch(() => null)) as { token?: string; studentId?: string; classTitle?: string; error?: string } | null;
    if (!res?.ok || !body?.token || !body.studentId) {
      const reason: Record<string, string> = {
        not_found: "No class has that code. Check it with your teacher.",
        class_closed: "This class is closed to new students. Ask your teacher to open it.",
        class_full: "This class is full.",
        rate_limited: "Too many tries. Please wait a minute.",
      };
      setError(reason[body?.error ?? ""] ?? "Cannot reach the server. Please try again.");
      return;
    }
    saveMembership({ token: body.token, studentId: body.studentId, firstName: name.trim(), classTitle: body.classTitle ?? clean, code: clean });
  }

  async function leave() {
    if (!token) return;
    setBusy(true);
    const res = await fetch("/api/study/me", { method: "DELETE", headers: { "x-student-token": token } }).catch(() => null);
    setBusy(false);
    if (!res?.ok && res?.status !== 404) {
      setError("You could not leave the class. Please try again.");
      return;
    }
    saveMembership(null);
    setLeaving(false);
    setTests(null);
    setTopics(null);
  }

  return (
    <main id="main" className="class-main">
      <nav aria-label="Breadcrumb" className="crumbs">
        <ol>
          <li>
            <Link href="/learn">Learn</Link>
          </li>
          <li>My class</li>
        </ol>
      </nav>

      <section className="class-hero" aria-labelledby="class-title">
        <p className="eyebrow">
          <span aria-hidden="true">[03]</span> Study class
        </p>
        <h1 id="class-title" className="display">
          {membership ? membership.classTitle : "Join your class"}
        </h1>
        <p className="lede">
          {membership
            ? `You are in this class as ${membership.firstName}. Your practice results go to your teacher, and your tests are below.`
            : "Type the class code your teacher gave you and your first name. No account and no email: only your first name and your results are kept, and you can leave at any time."}
        </p>
      </section>

      {error && (
        <p role="alert" className="topic-note">
          {error}
        </p>
      )}

      {!membership ? (
        <form onSubmit={(e) => void join(e)} className="topic-section" aria-labelledby="join-title">
          <h2 id="join-title">
            <span className="section-index" aria-hidden="true">
              01
            </span>
            Join
          </h2>
          <p className="form-row">
            <label htmlFor="class-code">Class code</label>
            <input
              id="class-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={6}
              minLength={6}
              required
              autoComplete="off"
              spellCheck={false}
              pattern="[A-Za-z2-9]{6}"
              aria-describedby="code-help"
            />
            <span id="code-help" className="topic-note">
              Six letters and numbers.
            </span>
          </p>
          <p className="form-row">
            <label htmlFor="first-name">Your first name</label>
            <input id="first-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoComplete="given-name" />
          </p>
          <p className="runner-actions">
            <button type="submit" className="btn btn-primary" disabled={busy} data-magnetic>
              {busy ? "Joining" : "Join the class"}
            </button>
          </p>
        </form>
      ) : (
        <>
          <section className="topic-section" aria-labelledby="tests-title">
            <h2 id="tests-title">
              <span className="section-index" aria-hidden="true">
                01
              </span>
              Tests
            </h2>
            {tests === null ? (
              <p className="topic-note">Loading your tests.</p>
            ) : tests.length === 0 ? (
              <p className="topic-note">Your teacher has not set a test yet.</p>
            ) : (
              <ol className="practice-list">
                {tests.map((t) => (
                  <li key={t.id} className="practice-item">
                    <h3>{t.title}</h3>
                    <p className="practice-record">
                      {STATUS_TEXT[t.status]}. {t.minutes} minutes plus {t.extraPct} percent extra time: {t.totalMinutes} minutes in all.
                    </p>
                    {t.status !== "closed" && (
                      <p className="runner-actions">
                        <Link href={`/learn/class/test/${t.id}`} className={t.status === "done" ? "btn btn-ghost" : "btn btn-primary"} data-magnetic>
                          {t.status === "ready" ? "Open the test" : t.status === "in_progress" ? "Continue the test" : "See your result"}
                          <span className="sr-only">: {t.title}</span>
                        </Link>
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="topic-section" aria-labelledby="topics-title">
            <h2 id="topics-title">
              <span className="section-index" aria-hidden="true">
                02
              </span>
              Your topics
            </h2>
            {topics === null ? (
              <p className="topic-note">Loading.</p>
            ) : topics.length === 0 ? (
              <p className="topic-note">
                No practice saved for this class yet. <Link href="/learn">Choose a topic</Link> and practise: your results come here.
              </p>
            ) : (
              <ul className="practice-list">
                {topics.map((t) => (
                  <li key={t.topicId} className="practice-item">
                    <h3>
                      <Link href={`/learn/${t.topicId}`}>{t.title}</Link>
                    </h3>
                    <p className="practice-record">
                      {t.mastered} of {t.of} practice tasks mastered.
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="topic-section" aria-labelledby="leave-title">
            <h2 id="leave-title">
              <span className="section-index" aria-hidden="true">
                03
              </span>
              Leave the class
            </h2>
            <p className="topic-note">Leaving deletes your name and every result in this class at once. Your progress in this browser stays.</p>
            <p className="runner-actions">
              {!leaving ? (
                <button type="button" className="btn btn-ghost" onClick={() => setLeaving(true)}>
                  Leave the class
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-primary" onClick={() => void leave()} disabled={busy}>
                    Yes, leave and delete my results
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setLeaving(false)}>
                    Stay in the class
                  </button>
                </>
              )}
            </p>
          </section>
        </>
      )}
    </main>
  );
}
