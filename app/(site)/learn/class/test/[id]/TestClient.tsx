"use client";

import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { MathText } from "@/components/ui/MathText";
import { useVoiceActions } from "@/components/speak/actions";
import { useShortcut } from "@/components/ui/shortcuts";
import { named } from "@/components/ui/named";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Topic } from "@unseen/curriculum/types";
import {
  DiagramLab,
  type Submission,
  type SubmitResult,
} from "@/components/lab/DiagramLab";
import {
  ASSESSED_TOOLS,
  answerSummary,
  helpSentence,
} from "@/components/lab/task";
import { clockText } from "@/components/learn/clock";
import { studentToken, useMembership } from "@/components/learn/learner";
import {
  TEST_STATUS,
  testTime,
  type StudentTest,
} from "@/components/learn/Rows";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { Confirm } from "@/components/ui/Confirm";
import { Icon } from "@/components/ui/Icon";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { useMedia } from "@/components/ui/useMedia";
import s from "@/components/page/paper.module.css";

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
type Curriculum = typeof import("@unseen/curriculum");

/** Minutes left at which the time is said without being asked. */
const ANNOUNCE_AT = [10, 5, 1];
const clockAt = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Taking a test (design plan, "12 Student test"; F47). Lit and still: only the digits change. Before
 * Start: the task count, the time with extra time, the help allowed, what happens at the end and a way
 * to check sound and voice first; opening the page never starts the clock. During: a bar with the
 * time, the end time, Say time left (or I) and Hand in stays at the top; the task list says Answered
 * or Unanswered (on a phone it opens from "Task 2 of 5"); each task is the Lab with no hints, tutor or
 * tour, and Change answer repeats the last saved answer. Hand in shows the counts and the unanswered
 * tasks, focuses Keep working, and the summary appears only once the server confirms. A lost reply is
 * checked against the attempt's status before another try is offered.
 */
export function TestClient({ id }: { id: string }) {
  const membership = useMembership();
  const { regions, say } = useSpeaker();
  const phone = useMedia("(max-width: 767px)");
  const [info, setInfo] = useState<StudentTest | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [lib, setLib] = useState<Curriculum | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<number | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<Summary | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [state, setState] = useState<RequestState>(IDLE);
  const [handing, setHanding] = useState<RequestState>(IDLE);
  const [asking, setAsking] = useState(false);
  const announced = useRef(new Set<number>());
  const taskHead = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLDetailsElement>(null);
  const resultHead = useRef<HTMLHeadingElement>(null);

  const post = useCallback(
    async (body: object) => {
      const token = studentToken();
      if (!token) return null;
      const res = await fetch(`/api/study/tests/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-student-token": token,
        },
        body: JSON.stringify(body),
      }).catch(() => null);
      const json = (await res?.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
      return { ok: !!res?.ok, status: res?.status ?? 0, body: json };
    },
    [id],
  );

  /** The attempt's status as the server sees it, or null when it cannot be reached. */
  const statusNow = useCallback(async () => {
    const token = studentToken();
    if (!token) return null;
    const res = await fetch("/api/study/tests", {
      headers: { "x-student-token": token },
      cache: "no-store",
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      tests?: StudentTest[];
    } | null;
    return body?.tests?.find((t) => t.id === id) ?? null;
  }, [id]);

  const showSummary = useCallback(
    (body: Record<string, unknown>) => {
      const sum = body.summary as Summary;
      setAsking(false);
      setSummary(sum);
      setScores((body.scores as Record<string, number>) ?? {});
      setOpen(null);
      setHanding(IDLE);
      say(sum.say);
      focusSoon(() => resultHead.current);
    },
    [say],
  );

  /**
   * Hand in. "Handed in" only on the server's confirmation; if the reply is lost, the attempt's status
   * decides what to say before another try is offered (Motion Guide, "Interrupted or uncertain").
   */
  const finish = useCallback(async () => {
    setHanding({ kind: "pending", label: "Handing in your test" });
    const r = await post({ op: "finish" });
    if (r?.ok && r.body?.summary) return showSummary(r.body);
    setHanding({
      kind: "pending",
      label: "Checking whether your test was handed in",
    });
    const t = await statusNow();
    if (t?.status === "done") {
      const again = await post({ op: "finish" });
      if (again?.ok && again.body?.summary) return showSummary(again.body);
      setHanding({
        kind: "stale",
        note: "Your test was handed in, but its summary did not load. Reload the page to see it.",
      });
      return;
    }
    setHanding({
      kind: "error",
      message: t
        ? "Not handed in yet. Your saved answers are kept: press Yes, hand in now again."
        : "The class cannot be reached, so the hand in is not confirmed. Your saved answers are kept: check the connection and try again.",
    });
  }, [post, statusNow, showSummary]);

  // What the test is, before the clock starts. A test already handed in shows its summary.
  useEffect(() => {
    if (!membership?.token) return;
    let live = true;
    void statusNow().then((t) => {
      if (!live) return;
      setInfo(t);
      if (!t)
        setState({
          kind: "error",
          message:
            "This test is not in your class, or the class cannot be reached. Reload the page to try again.",
        });
      else if (t.status === "done") void finish();
    });
    return () => {
      live = false;
    };
  }, [membership?.token, statusNow, finish]);

  // The clock: one tick a second while the test runs, the time said at set minutes, and a hand in
  // when the time is up. Only the digits change: the page itself stays still.
  useEffect(() => {
    if (deadline === null || summary || !lib) return;
    const timer = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const left = deadline - t;
      for (const m of ANNOUNCE_AT) {
        if (
          left <= m * 60_000 &&
          left > (m - 1) * 60_000 &&
          !announced.current.has(m)
        ) {
          announced.current.add(m);
          say(lib.spokenTimeLeft(left));
        }
      }
      if (left <= 0) {
        window.clearInterval(timer);
        say("Time is up. Handing in your answers.");
        void finish();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, summary, lib, finish, say]);

  async function start() {
    setState({ kind: "pending", label: "Starting the test" });
    // The diagrams and the spoken clock come with the curriculum, loaded once for the whole test.
    const [r, curriculum] = await Promise.all([
      post({ op: "start" }),
      import("@unseen/curriculum").catch(() => null),
    ]);
    if (!r?.ok || !curriculum) {
      setState({
        kind: "error",
        message:
          r?.body?.error === "test_closed"
            ? "Your teacher has closed this test."
            : "The test could not start. Check the connection and start again.",
      });
      return;
    }
    const test = r.body!.test as StudentTest;
    const list = r.body!.items as Item[];
    // Trust the server's remaining time over this device's clock.
    setDeadline(Date.now() + (test.msLeft ?? 0));
    setNow(Date.now());
    setLib(curriculum);
    setItems(list);
    setInfo(test);
    setState(IDLE);
    say(
      `The test has started. ${list.length} tasks. ${curriculum.spokenTimeLeft(test.msLeft ?? 0)}`,
    );
  }

  const answered = items?.filter((i) => i.answered).length ?? 0;
  const sayTime = useCallback(() => {
    if (deadline !== null && lib)
      say(
        `${lib.spokenTimeLeft(deadline - Date.now())} ${answered} of ${items?.length ?? 0} answered.`,
      );
  }, [deadline, lib, answered, items?.length, say]);

  // I anywhere on the page, inside the Lab too (the engine leaves I free), says the time left.
  const running = deadline !== null && !summary;
  useShortcut("i", () => running && sayTime());
  // By voice a running test is never left by accident, and nothing here answers for the student.
  useVoiceActions((a) => {
    if (!running) return false;
    if (a.kind === "askTutor") return "The tutor is closed during a test.";
    return (
      ["navigate", "openTopic", "build"].includes(a.kind) &&
      "Your test is still running, so this page stays open. To leave it, use the Menu: your saved answers are kept."
    );
  });

  function openTask(i: number) {
    setOpen(i);
    setAsking(false);
    if (picker.current) picker.current.open = false;
    focusSoon(() => taskHead.current);
  }

  const left = deadline === null ? null : deadline - now;
  const current = open === null || !items || !lib ? null : items[open]!;
  const topic: Topic | undefined = current
    ? lib?.topicById(current.topicId)
    : undefined;
  const practice =
    topic && current ? lib?.practiceById(topic, current.practiceId) : undefined;
  const unanswered =
    items?.map((it, i) => ({ it, i })).filter(({ it }) => !it.answered) ?? [];

  async function save(sub: Submission): Promise<SubmitResult> {
    if (!current || !practice || !topic) return null;
    const r = await post({
      op: "answer",
      practiceId: current.practiceId,
      answer: sub.answer,
    });
    if (r?.status === 409) {
      // The time ran out on the server: hand in, and say "handed in" only once the server confirms it.
      void finish();
      return {
        refused:
          "Time is up, so this answer was not saved. Handing in your saved answers.",
      };
    }
    if (!r?.ok) return null;
    const label = (nid: string) =>
      topic.doc.elements.find((e) => e.id === nid)?.label ?? nid;
    setSaved((m) => ({
      ...m,
      [current.practiceId]: answerSummary(practice.task, sub.answer, label),
    }));
    setItems(
      (list) =>
        list?.map((x) =>
          x.practiceId === current.practiceId ? { ...x, answered: true } : x,
        ) ?? null,
    );
    const nextOpen =
      items?.findIndex(
        (x, i) =>
          i !== open && !x.answered && x.practiceId !== current.practiceId,
      ) ?? -1;
    return {
      label: "Saved",
      say: String(
        r.body?.say ?? "Answer saved. You can change it until the time is up.",
      ),
      retry: false,
      next:
        nextOpen >= 0
          ? [
              {
                label: `Next unanswered: task ${nextOpen + 1}`,
                onClick: () => openTask(nextOpen),
              },
            ]
          : [{ label: "Hand in", onClick: () => setAsking(true) }],
    };
  }

  if (!membership) {
    return (
      <main id="main" className={s.main}>
        <h1 className={s.title}>Join your class first.</h1>
        <p className={s.lede}>
          This test belongs to a study class. Join it with the code your teacher
          gave you.
        </p>
        <p className={s.row} style={{ marginTop: 24 }}>
          <Link href="/learn/class" className="btn btn-primary">
            Join a class
          </Link>
        </p>
      </main>
    );
  }

  const taskList = items && (
    <ol className={s.taskList} aria-label="Tasks">
      {items.map((it, i) => (
        <li key={it.practiceId} aria-current={open === i ? "step" : undefined}>
          <span>
            {i + 1}. <MathText text={it.title} />
            <span className={s.muted}>
              {" "}
              {it.answered ? "Answered" : "Unanswered"}
            </span>
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openTask(i)}
            {...named(
              it.answered ? "Change answer" : "Answer",
              `task ${i + 1}`,
            )}
          />
        </li>
      ))}
    </ol>
  );

  return (
    <main id="main" className={s.main}>
      {regions}
      <nav aria-label="Breadcrumb" className={s.crumbs}>
        <ol>
          <li>
            <Link href={PAGES.join.href}>{PAGES.join.title}</Link>
          </li>
          <li>
            <Link href="/learn/class">{membership.classTitle}</Link>
          </li>
          <li>Test</li>
        </ol>
      </nav>
      <h1 className={s.title}>{info?.title ?? "Test"}</h1>

      {info && !items && !summary && (
        <section className={s.section} aria-labelledby="before-h">
          <h2 id="before-h" className="sr-only">
            Before you start
          </h2>
          <p className={s.lede}>
            {info.practiceIds.length} task
            {info.practiceIds.length === 1 ? "" : "s"}. {testTime(info)}.
          </p>
          <ul className={s.goals}>
            <li>
              The time starts when you press Start test and does not stop, even
              if you leave this page.
            </li>
            <li>{helpSentence(ASSESSED_TOOLS, false)}</li>
            <li>
              You can change an answer until the time is up. The last saved
              answer counts.
            </li>
            <li>
              When the time is up, your saved answers are handed in by
              themselves.
            </li>
            <li>Press I at any time to hear the time left.</li>
          </ul>
          <p className={s.rowMeta}>{TEST_STATUS[info.status]}</p>
          <p className={s.row}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void start()}
              disabled={state.kind === "pending" || info.status === "closed"}
            >
              <Icon name="play" />
              {info.status === "in_progress" ? "Continue test" : "Start test"}
            </button>
            <Link href="/voice">Check sound and voice first</Link>
          </p>
        </section>
      )}
      <RequestStatus state={state} />

      {summary && (
        <section className={s.section} aria-labelledby="result-h">
          <h2 id="result-h" ref={resultHead} tabIndex={-1} className={s.h2}>
            Your result
          </h2>
          <p className={s.time}>{summary.score} of 100</p>
          <p className={s.lede}>{summary.say}</p>
          {items && (
            <ol className={s.rows}>
              {items.map((it, i) => (
                <li key={it.practiceId} className={s.task}>
                  <p className={s.rowTitle}>
                    {i + 1}. {it.prompt}
                  </p>
                  <p className={s.rowMeta}>
                    {scores[it.practiceId] === undefined
                      ? "Not answered."
                      : `Score ${scores[it.practiceId]}.`}
                  </p>
                </li>
              ))}
            </ol>
          )}
          <p className={s.row}>
            <Link href="/learn/class" className="btn btn-secondary">
              Back to my class
            </Link>
          </p>
        </section>
      )}

      {items && !summary && left !== null && (
        <>
          {/* Still, and always in reach: the time, the end time, Say time left and Hand in. */}
          <div className={s.dockTop} role="group" aria-label="Time and hand in">
            <p>
              <span className={s.time} aria-hidden="true">
                {clockText(left)}
              </span>{" "}
              <span className={s.muted}>
                left, ends at {clockAt(deadline!)}. {answered} of {items.length}{" "}
                answered.
              </span>
            </p>
            <p className={s.row}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={sayTime}
              >
                <Icon name="sound" />
                Say time left (I)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAsking(true)}
              >
                Hand in
              </button>
            </p>
          </div>

          <section className={s.section} aria-labelledby="tasks-h">
            <h2 id="tasks-h" className="sr-only">
              Tasks
            </h2>
            {phone ? (
              <details ref={picker} className={s.picker}>
                <summary>
                  {open === null
                    ? `Tasks: ${answered} of ${items.length} answered`
                    : `Task ${open + 1} of ${items.length}`}
                </summary>
                {taskList}
              </details>
            ) : (
              taskList
            )}
          </section>

          {current && topic && practice && open !== null && (
            <section className={s.section} aria-labelledby="task-h">
              <h2 id="task-h" ref={taskHead} tabIndex={-1} className={s.h3}>
                <MathText text={current.title} />
              </h2>
              {saved[current.practiceId] && (
                <p className={s.muted}>
                  Your saved answer: {saved[current.practiceId]}. Saving again
                  replaces it.
                </p>
              )}
              {!saved[current.practiceId] && current.answered && (
                <p className={s.muted}>
                  You saved an answer for this task. Saving again replaces it.
                </p>
              )}
              <DiagramLab
                key={current.practiceId}
                doc={topic.doc}
                source={{ kind: "topic", id: topic.id }}
                embed={null}
                task={practice.task}
                taskLabel={`Task ${open + 1} of ${items.length}`}
                onSubmit={save}
                submitLabel="Save this answer"
                tools={ASSESSED_TOOLS}
              />
            </section>
          )}
        </>
      )}

      {/* Outside the running test, so it closes (and gives focus back) when the summary replaces the test. */}
      {items && (
        <Confirm
          open={asking}
          title="Hand in now?"
          keepLabel="Keep working"
          confirmLabel="Yes, hand in now"
          state={handing}
          onKeep={() => {
            setAsking(false);
            setHanding(IDLE);
          }}
          onConfirm={() => void finish()}
        >
          <p>
            {answered} of {items.length} answered, {items.length - answered}{" "}
            unanswered. After handing in you cannot change an answer.
          </p>
          {unanswered.length > 0 && (
            <ul className={s.goals}>
              {unanswered.map(({ it, i }) => (
                <li key={it.practiceId}>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => openTask(i)}
                  >
                    Answer task {i + 1}: <MathText text={it.title} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Confirm>
      )}
    </main>
  );
}
