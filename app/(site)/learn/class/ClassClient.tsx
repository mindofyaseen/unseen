"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { saveMembership, useMembership } from "@/components/learn/learner";
import { TestRow, TopicRow, type StudentTest } from "@/components/learn/Rows";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { Confirm } from "@/components/ui/Confirm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { failureWords } from "@/components/ui/failures";
import s from "@/components/page/paper.module.css";

interface MeTopic {
  topicId: string;
  title: string;
  stage: string;
  mastered: number;
  of: number;
}

/** A pasted code keeps only its letters and digits: "abc 234" and "ABC-234" both join ABC234. */
const cleanCode = (raw: string) =>
  raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);

const JOIN_ERRORS: Record<string, string> = {
  not_found: "No class has that code. Check it with your teacher.",
  class_closed:
    "This class is closed to new students. Your teacher can open it again.",
  class_full: "This class is full. Ask your teacher.",
};

/**
 * Study class (design plan, "11 Study class"): join with the class code and a first name, then the
 * class's topics with their stages and its tests with the action the server allows. Leaving names the
 * class, says the results are deleted and focuses Stay first.
 */
export function ClassClient() {
  const membership = useMembership();
  const { regions, say } = useSpeaker();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [join, setJoin] = useState<RequestState>(IDLE);
  const [topics, setTopics] = useState<MeTopic[] | null>(null);
  const [tests, setTests] = useState<StudentTest[] | null>(null);
  const [load, setLoad] = useState<RequestState>(IDLE);
  const [leave, setLeave] = useState<RequestState>(IDLE);
  const [asking, setAsking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const token = membership?.token ?? null;

  useEffect(() => {
    if (!token) return;
    let live = true;
    const headers = { "x-student-token": token };
    void Promise.all([
      fetch("/api/study/me", { headers, cache: "no-store" }).catch(() => null),
      fetch("/api/study/tests", { headers, cache: "no-store" }).catch(
        () => null,
      ),
    ]).then(async ([me, list]) => {
      if (!live) return;
      if (me?.status === 404) {
        // The teacher removed this student or deleted the class.
        saveMembership(null);
        setJoin({
          kind: "error",
          message:
            "This browser is no longer in a class. Your teacher may have removed you. You can join again.",
        });
        return;
      }
      if (!me?.ok) {
        setLoad({
          kind: "stale",
          note: "Your class could not be reached. Check the connection and reload the page.",
        });
        return;
      }
      const meBody = (await me.json().catch(() => null)) as {
        topics?: MeTopic[];
      } | null;
      const listBody = (await list?.json().catch(() => null)) as {
        tests?: StudentTest[];
      } | null;
      setTopics(meBody?.topics ?? []);
      setTests(listBody?.tests ?? []);
      setLoad(IDLE);
    });
    return () => {
      live = false;
    };
  }, [token]);

  async function joinClass(e: React.FormEvent) {
    e.preventDefault();
    const clean = cleanCode(code);
    setJoin({ kind: "pending", label: "Joining the class" });
    const res = await fetch(
      `/api/study-classes/${encodeURIComponent(clean)}/join`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: name.trim() }),
      },
    ).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      token?: string;
      studentId?: string;
      classTitle?: string;
      error?: string;
    } | null;
    if (!res?.ok || !body?.token || !body.studentId) {
      setJoin({
        kind: "error",
        message: failureWords(body?.error, {
          own: JOIN_ERRORS,
          retryAfter: res?.headers.get("retry-after"),
          fallback:
            "The class could not be reached. Check the connection and join again.",
        }),
        ...(body?.error === "not_found"
          ? { fix: { href: "#class-code", label: "Check the code" } }
          : {}),
      });
      return;
    }
    saveMembership({
      token: body.token,
      studentId: body.studentId,
      firstName: name.trim(),
      classTitle: body.classTitle ?? clean,
      code: clean,
    });
    setJoin(IDLE);
    say(`You joined ${body.classTitle ?? "the class"}.`);
    focusSoon(() => heading.current);
  }

  async function confirmLeave() {
    if (!token) return;
    setLeave({ kind: "pending", label: "Leaving the class" });
    const res = await fetch("/api/study/me", {
      method: "DELETE",
      headers: { "x-student-token": token },
    }).catch(() => null);
    if (!res?.ok && res?.status !== 404) {
      setLeave({
        kind: "error",
        message:
          "You are still in the class: leaving did not reach the server. Try again.",
      });
      return;
    }
    setAsking(false);
    saveMembership(null);
    setTopics(null);
    setTests(null);
    setLeave(IDLE);
    setCode("");
    say("You left the class. Your name and results are deleted.");
    // A successful departure returns to the join field (Motion Guide, "Study class").
    focusSoon(() => document.getElementById("class-code"));
  }

  return (
    <main id="main" className={s.main}>
      {regions}
      <nav aria-label="Breadcrumb" className={s.crumbs}>
        <ol>
          <li>
            <Link href={PAGES.join.href}>{PAGES.join.title}</Link>
          </li>
          <li>{PAGES.studyClass.title}</li>
        </ol>
      </nav>
      <h1
        ref={heading}
        className={membership ? `${s.title} ${s.titleRule}` : s.title}
        tabIndex={-1}
      >
        {membership ? membership.classTitle : PAGES.studyClass.title}
      </h1>
      <p className={s.lede}>
        {membership
          ? `You are in this class as ${membership.firstName}. Your practice results go to your teacher.`
          : "Your teacher keeps your topics and tests here. Type the code of your study class once. For one live lesson use Join a class."}
      </p>

      {!membership ? (
        <form
          className={s.form}
          onSubmit={(e) => void joinClass(e)}
          aria-label="Join a study class"
        >
          <label className={s.field}>
            Class code
            <input
              id="class-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={12}
              required
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <label className={s.field}>
            First name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              required
              autoComplete="given-name"
            />
          </label>
          <p className={s.muted}>
            Use the name your teacher asked for. Only your first name and your
            results are kept.
          </p>
          <p className={s.row}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={join.kind === "pending"}
            >
              {join.kind === "pending" ? "Joining the class" : "Join the class"}
            </button>
          </p>
          <RequestStatus state={join} />
        </form>
      ) : (
        <>
          <RequestStatus state={load} />
          <section className={s.section} aria-labelledby="topics-h">
            <h2 id="topics-h" className={s.h2}>
              My topics
            </h2>
            {topics === null ? (
              <p className={s.muted}>Loading your topics.</p>
            ) : topics.length === 0 ? (
              <p className={s.muted}>
                No topics assigned yet. Practise any lesson and it appears here.
              </p>
            ) : (
              <ol className={s.rows}>
                {topics.map((t) => (
                  <TopicRow
                    key={t.topicId}
                    id={t.topicId}
                    title={t.title}
                    stage={t.stage}
                    detail={`${t.mastered} of ${t.of} tasks mastered`}
                  />
                ))}
              </ol>
            )}
          </section>

          <section className={s.section} aria-labelledby="tests-h">
            <h2 id="tests-h" className={s.h2}>
              Tests
            </h2>
            {tests === null ? (
              <p className={s.muted}>Loading your tests.</p>
            ) : tests.length === 0 ? (
              <p className={s.muted}>Your teacher has not set a test yet.</p>
            ) : (
              <ol className={s.rows}>
                {tests.map((t) => (
                  <TestRow key={t.id} test={t} />
                ))}
              </ol>
            )}
          </section>

          <section className={s.danger} aria-labelledby="leave-h">
            <h2 id="leave-h" className={s.h3}>
              Leave the class
            </h2>
            <p className={s.muted}>
              Leaving deletes your name and your results in{" "}
              {membership.classTitle} straight away.
            </p>
            <p className={s.row}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setLeave(IDLE);
                  setAsking(true);
                }}
              >
                Leave the class
              </button>
            </p>
          </section>

          <Confirm
            open={asking}
            title={`Leave ${membership.classTitle}?`}
            keepLabel="Stay"
            confirmLabel="Yes, leave and delete my results"
            state={leave}
            onKeep={() => setAsking(false)}
            onConfirm={() => void confirmLeave()}
          >
            <p>
              Your name and every result in this class are deleted now. This
              cannot be undone.
            </p>
          </Confirm>
        </>
      )}
    </main>
  );
}
