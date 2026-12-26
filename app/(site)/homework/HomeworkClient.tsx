"use client";

import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { MathText } from "@/components/ui/MathText";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  parseTactileDoc,
  type Task,
  type TactileDoc,
} from "@unseen/tactile-schema";
import type { GradeResult } from "@unseen/engine";
import {
  DiagramLab,
  type Submission,
  type SubmitResult,
} from "@/components/lab/DiagramLab";
import { sourceFor } from "@/components/lab/source";
import { ASSESSED_TOOLS, helpSentence } from "@/components/lab/task";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { failureWords } from "@/components/ui/failures";
import s from "@/components/page/paper.module.css";

interface Assignment {
  title: string;
  doc: TactileDoc;
  task: Task;
  open: boolean;
  dueAt: string | null;
}

const OPEN_ERRORS: Record<string, string> = {
  not_found: "No homework has that code. Check it with your teacher.",
  unavailable: "Homework cannot be reached right now. Try again in a minute.",
};
/** Refusals the learner can do something about. Anything else is a send that did not arrive. */
const SUBMIT_ERRORS: Record<string, string> = {
  closed:
    "This homework closed before your answer arrived. Your work is kept here: tell your teacher.",
  rate_limited:
    "Too many answers from this network. Your work is kept here: submit again {again}.",
  quota_reached:
    "This homework holds the most answers it can. Your work is kept here: tell your teacher.",
  too_large:
    "This answer is too long to send. Your work is kept here: tell your teacher.",
  storage_full:
    "Unseen cannot take more answers right now. Your work is kept here: submit again later.",
  internal_error:
    "Something went wrong in Unseen. Your work is kept here: tell your teacher.",
};
/** What a new attempt does to the old one (server: every submission is kept with its time). */
const POLICY =
  "You can submit again. Every attempt is kept, and your teacher sees each one with its time.";

/** "Friday, 9 January 2027 at 17:00 GMT+5": the due time in the student's own time zone, named. */
function dueText(iso: string): string {
  // dateStyle and timeStyle cannot be combined with timeZoneName, so the parts are named one by one.
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

/**
 * Homework (design plan, "13 Homework"; F09). No account: the code the teacher gave opens the
 * assignment, then the title, due time, open or closed and the help allowed. Name sits above the Lab
 * and the Lab's own Start begins; the Lab carries the instruction and the answer row. Submit waits
 * until the server has graded it, then says the grade, what to do per item and the attempt policy. A
 * closed homework starts no new attempt. A failed or refused send keeps the work and says why.
 */
export function HomeworkClient({ initialCode = "" }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode.toUpperCase().slice(0, 6));
  const [name, setName] = useState("");
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [state, setState] = useState<RequestState>(IDLE);
  const heading = useRef<HTMLHeadingElement>(null);
  const clean = code.trim().toUpperCase();

  async function open(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "pending", label: "Opening the homework" });
    const res = await fetch(
      `/api/assignments/${encodeURIComponent(clean)}`,
    ).catch(() => null);
    const body = (await res?.json().catch(() => null)) as
      (Assignment & { error?: string }) | null;
    if (!res?.ok || !body?.doc) {
      setState({
        kind: "error",
        message: failureWords(body?.error, {
          own: OPEN_ERRORS,
          retryAfter: res?.headers.get("retry-after"),
          fallback:
            "Homework cannot be reached. Check the connection and open it again.",
        }),
        ...(body?.error === "not_found"
          ? { fix: { href: "#hw-code", label: "Check the code" } }
          : {}),
      });
      return;
    }
    const parsed = parseTactileDoc(body.doc);
    if (!parsed.ok) {
      setState({
        kind: "error",
        message:
          "This homework could not be opened. Tell your teacher the code.",
      });
      return;
    }
    setAssignment({ ...body, doc: parsed.doc });
    setState(IDLE);
    focusSoon(() => heading.current);
  }

  async function submit(sub: Submission): Promise<SubmitResult> {
    if (!name.trim())
      return {
        refused:
          "Type your name first, so your teacher knows whose answer this is. Your work is kept.",
        fix: { href: "#hw-name", label: "Your name" },
      };
    const res = await fetch(
      `/api/assignments/${encodeURIComponent(clean)}/submit`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          studentName: name.trim(),
          answer: sub.answer,
          actions: sub.actions,
          durationMs: sub.durationMs,
        }),
      },
    ).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      grade?: GradeResult;
      error?: string;
    } | null;
    if (!res?.ok || !body?.grade)
      return body?.error && body.error in SUBMIT_ERRORS
        ? {
            refused: failureWords(body.error, {
              own: SUBMIT_ERRORS,
              retryAfter: res?.headers.get("retry-after"),
              fallback: "",
            }),
          }
        : null;
    return {
      label: "Handed in",
      grade: body.grade,
      say: `${body.grade.summary} ${body.grade.items.map((i) => i.message).join(" ")}`,
      policy: POLICY,
      next: [{ label: "Open another homework", onClick: reset }],
    };
  }

  function reset() {
    setAssignment(null);
    setState(IDLE);
    focusSoon(() => document.getElementById("hw-code"));
  }

  return (
    <main id="main" className={s.main}>
      <p className={s.eyebrow}>{PAGES.join.title}</p>
      <h1 ref={heading} className={s.title} tabIndex={-1}>
        {assignment ? (
          <MathText text={assignment.title} />
        ) : (
          PAGES.homework.title
        )}
      </h1>

      {!assignment ? (
        <>
          <p className={s.lede}>
            Type the six character code your teacher gave you.
          </p>
          <form
            className={s.form}
            onSubmit={(e) => void open(e)}
            aria-label="Open homework"
          >
            <label className={s.field}>
              Homework code
              <input
                id="hw-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={6}
                autoComplete="off"
                spellCheck={false}
                required
                pattern="[A-Za-z2-9]{6}"
              />
            </label>
            <p className={s.row}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={state.kind === "pending"}
              >
                {state.kind === "pending"
                  ? "Opening the homework"
                  : "Open homework"}
              </button>
            </p>
            <RequestStatus state={state} />
          </form>
        </>
      ) : (
        <>
          <p className={s.rowMeta} style={{ marginTop: 12 }}>
            <span>{assignment.open ? "Open" : "Closed"}</span>
            {assignment.dueAt && <span>Due {dueText(assignment.dueAt)}</span>}
          </p>
          {assignment.open ? (
            <>
              <p className={s.muted} style={{ marginTop: 12 }}>
                {helpSentence(ASSESSED_TOOLS, false)}
              </p>
              <div className={s.form}>
                <label className={s.field}>
                  Your name
                  <input
                    id="hw-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    required
                    autoComplete="name"
                  />
                </label>
                <p className={s.muted}>
                  Your teacher sees this name with your answer. Then press Start
                  in the diagram below.
                </p>
              </div>
              <section className={s.section} aria-label="Your work">
                <DiagramLab
                  doc={assignment.doc}
                  source={sourceFor(assignment.doc)}
                  embed={null}
                  task={assignment.task}
                  onSubmit={submit}
                  tools={ASSESSED_TOOLS}
                />
              </section>
            </>
          ) : (
            <div className={s.instruction} style={{ marginTop: 20 }}>
              <p>
                <strong>This homework is closed.</strong> It no longer takes
                answers. Check the code with your teacher, or open another
                homework.
              </p>
            </div>
          )}
          <p className={s.row} style={{ marginTop: 32 }}>
            <button type="button" className="btn-link" onClick={reset}>
              Open another homework
            </button>
            <Link href="/learn">Back to Lessons</Link>
          </p>
        </>
      )}
    </main>
  );
}
