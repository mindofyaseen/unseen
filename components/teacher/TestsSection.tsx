"use client";

import { focusSoon } from "@/components/ui/focus";
import { printMath } from "@/components/lab/format";
import { useCallback, useEffect, useState } from "react";
import { ASSESSED_TOOLS, helpSentence } from "@/components/lab/task";
import { Confirm } from "@/components/ui/Confirm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { call, totalMinutes } from "./api";
import { ClassPicker, type ClassRow } from "./StudySection";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

/** The curriculum's practice tasks by topic, sent by the page (the browser never loads the curriculum). */
export type PracticeOptions = {
  topicId: string;
  title: string;
  items: { id: string; prompt: string }[];
}[];

interface TestRow {
  id: string;
  title: string;
  practiceIds: string[];
  minutes: number;
  extraPct: number;
  totalMinutes: number;
  open: boolean;
  started: number;
  finished: number;
}
interface TestDetail extends TestRow {
  items: {
    topicId: string;
    practiceId: string;
    title: string;
    prompt: string;
  }[];
  students: {
    studentId: string;
    firstName: string;
    startedAt: string | null;
    finishedAt: string | null;
    done: boolean;
    answered: number;
    score: number | null;
    scores: Record<string, number>;
  }[];
}

/** The choice of one task in the form for a new test. */
const taskField = (n: number) =>
  document
    .getElementById(`task-${n}-h`)
    ?.parentElement?.querySelector("select");

/**
 * Tests (design plan, "Teacher / study classes and tests"): the chosen class is named above the
 * builder and the results. Title, tasks (Add task, Remove task N), Minutes and Extra time in that
 * order, the total recalculated at once ("40 minutes plus 25 percent gives 50 minutes") and the
 * learner's instructions previewed. Pick a test to Open or Close it (the effect on attempts is said),
 * Rename it, read results per student (not started, in progress, missing and zero kept apart) or
 * delete it behind a named confirmation.
 */
export function TestsSection({
  code,
  onPick,
  classes,
  options,
  toClass,
}: {
  code: string | null;
  onPick: (code: string | null) => void;
  classes: ClassRow[] | null;
  options: PracticeOptions;
  toClass: () => void;
}) {
  const [tests, setTests] = useState<TestRow[] | null>(null);
  const [title, setTitle] = useState("");
  const [tasks, setTasks] = useState<string[]>([""]);
  const [minutes, setMinutes] = useState("30");
  const [extra, setExtra] = useState("50");
  const [state, setState] = useState<RequestState>(IDLE);
  const [pick, setPick] = useState<string | null>(null);
  const [detail, setDetail] = useState<TestDetail | null>(null);
  const [rename, setRename] = useState("");
  const [ask, setAsk] = useState(false);
  const [asking, setAsking] = useState<RequestState>(IDLE);
  const cls = classes?.find((c) => c.code === code);
  const m = Number(minutes);
  const x = Number(extra);
  const valid =
    Number.isFinite(m) &&
    m >= 1 &&
    m <= 180 &&
    Number.isFinite(x) &&
    x >= 0 &&
    x <= 200;
  const prompt = (id: string) =>
    options.flatMap((o) => o.items).find((i) => i.id === id)?.prompt ?? id;

  const reload = useCallback(async (c: string) => {
    const r = await call<{ tests: TestRow[] }>(
      "GET",
      `/api/study-classes/${c}/tests`,
    );
    setTests(r.ok ? r.data.tests : []);
  }, []);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => {
      if (!live) return;
      setTests(null);
      setPick(null);
      setDetail(null);
      if (code) void reload(code);
    });
    return () => {
      live = false;
    };
  }, [code, reload]);

  const open = useCallback(
    async (id: string | null) => {
      setPick(id);
      setDetail(null);
      if (!id || !code) return;
      const r = await call<TestDetail>(
        "GET",
        `/api/study-classes/${code}/tests/${id}`,
      );
      if (r.ok) {
        setDetail(r.data);
        setRename(r.data.title);
      } else setState({ kind: "error", message: r.error });
    },
    [code],
  );

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const ids = tasks.filter(Boolean);
    if (!code || !ids.length || !valid)
      return setState({
        kind: "error",
        message: !ids.length
          ? "Add at least one task."
          : "Minutes run from 1 to 180 and extra time from 0 to 200 percent.",
      });
    setState({ kind: "pending", label: "Creating the test" });
    const r = await call<{ id: string }>(
      "POST",
      `/api/study-classes/${code}/tests`,
      { title: title.trim(), practiceIds: ids, minutes: m, extraPct: x },
    );
    if (!r.ok)
      return setState({
        kind: "error",
        message: `The test was not created. ${r.error}`,
      });
    setTitle("");
    setTasks([""]);
    await reload(code);
    await open(r.data.id);
    setState({
      kind: "done",
      label: "Created",
      detail: `${title.trim()} is ready and open for ${cls?.title}.`,
    });
  }

  async function patch(
    change: { title?: string; open?: boolean },
    done: string,
  ) {
    if (!code || !detail) return;
    const r = await call(
      "PATCH",
      `/api/study-classes/${code}/tests/${detail.id}`,
      change,
    );
    if (!r.ok)
      return setState({
        kind: "error",
        message: `${detail.title} is unchanged. ${r.error}`,
      });
    setDetail({ ...detail, ...change });
    await reload(code);
    setState({ kind: "done", label: "Saved", detail: done });
  }

  async function remove() {
    if (!code || !detail) return;
    setAsking({ kind: "pending", label: "Deleting the test" });
    const r = await call(
      "DELETE",
      `/api/study-classes/${code}/tests/${detail.id}`,
    );
    if (!r.ok)
      return setAsking({
        kind: "error",
        message: `Nothing changed. ${r.error}`,
      });
    setAsk(false);
    setState({
      kind: "done",
      label: "Deleted",
      detail: `${detail.title} and every attempt are deleted.`,
    });
    setDetail(null);
    setPick(null);
    await reload(code);
  }

  return (
    <div className={t.stack}>
      <h2 className={s.h2}>{cls ? `Tests: ${cls.title}` : "Tests"}</h2>
      {cls && (
        <p>
          <button type="button" className="btn-link" onClick={toClass}>
            Back to class
          </button>
        </p>
      )}
      <ClassPicker classes={classes} code={code} onPick={onPick} />
      {!code ? (
        <p className={s.muted}>
          Tests belong to a study class. Pick one, or create one under Study
          classes.
        </p>
      ) : (
        <>
          <form
            className={t.form}
            onSubmit={(e) => void create(e)}
            aria-label={`New test for ${cls?.title ?? "this class"}`}
          >
            <h3 className={s.h3}>New test</h3>
            <label className={s.field}>
              Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={120}
                placeholder="Quadratics check"
              />
            </label>
            <fieldset className={t.fieldset}>
              <legend>Tasks</legend>
              {tasks.map((v, i) => (
                <div key={i} className={s.searchRow}>
                  <label className={s.field}>
                    <span id={`task-${i}-h`}>Task {i + 1}</span>
                    <select
                      value={v}
                      onChange={(e) =>
                        setTasks((all) =>
                          all.map((a, j) => (j === i ? e.target.value : a)),
                        )
                      }
                    >
                      <option value="">Choose a practice task</option>
                      {options.map((o) => (
                        <optgroup key={o.topicId} label={printMath(o.title)}>
                          {o.items.map((it) => (
                            <option
                              key={it.id}
                              value={it.id}
                              disabled={tasks.includes(it.id) && it.id !== v}
                            >
                              {it.prompt}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  {tasks.length > 1 && (
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => {
                        setTasks((all) => all.filter((_, j) => j !== i));
                        focusSoon(() =>
                          taskField(Math.min(i, tasks.length - 2)),
                        );
                      }}
                    >
                      Remove task {i + 1}
                    </button>
                  )}
                </div>
              ))}
              <p className={s.row}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={tasks.length >= 20}
                  onClick={() => {
                    setTasks((all) => [...all, ""]);
                    focusSoon(() => taskField(tasks.length));
                  }}
                >
                  Add task
                </button>
              </p>
            </fieldset>
            <div className={s.searchRow}>
              <label className={s.field}>
                Minutes
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
              <label className={s.field}>
                Extra time percentage
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={extra}
                  onChange={(e) => setExtra(e.target.value)}
                />
              </label>
            </div>
            <p
              className={t.total}
              key={`${minutes}-${extra}`}
              aria-live="polite"
            >
              {valid
                ? `${m} minutes plus ${x} percent gives ${totalMinutes(m, x)} minutes.`
                : "Minutes run from 1 to 180 and extra time from 0 to 200 percent."}
            </p>
            <div className={t.card}>
              <p className={s.muted}>What students read before they start:</p>
              <p>
                {tasks.filter(Boolean).length} task
                {tasks.filter(Boolean).length === 1 ? "" : "s"}.{" "}
                {valid ? `${totalMinutes(m, x)} minutes in all.` : ""} No hints
                and no tutor. {helpSentence(ASSESSED_TOOLS, false)} The time
                starts when they press Start test; at the end their saved
                answers are handed in.
              </p>
            </div>
            <p className={s.row}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={state.kind === "pending"}
              >
                Create the test
              </button>
            </p>
          </form>
          <RequestStatus state={state} />

          <label className={s.field}>
            Pick a test
            <select
              value={pick ?? ""}
              onChange={(e) => void open(e.target.value || null)}
            >
              <option value="">
                {tests?.length ? "Choose a test" : "No tests yet"}
              </option>
              {tests?.map((x2) => (
                <option key={x2.id} value={x2.id}>
                  {x2.title} ({x2.open ? "open" : "closed"}, {x2.finished} of{" "}
                  {x2.started} handed in)
                </option>
              ))}
            </select>
          </label>

          {detail && (
            <section className={t.stack} aria-labelledby="test-h">
              <h3 id="test-h" className={s.h3}>
                {detail.title}: {detail.open ? "open" : "closed"}
              </h3>
              <p className={s.muted}>
                {detail.practiceIds.length} tasks, {detail.minutes} minutes plus{" "}
                {detail.extraPct} percent: {detail.totalMinutes} minutes.
              </p>
              <p className={s.row}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    void patch(
                      { open: !detail.open },
                      detail.open
                        ? "Closed: no one can start it now. Attempts already started run to their own deadline."
                        : "Open: students can start it.",
                    )
                  }
                >
                  {detail.open ? "Close the test" : "Open the test"}
                </button>
              </p>
              <p className={s.muted}>
                {detail.open
                  ? "Closing stops new starts; attempts already started run to their own deadline."
                  : "Opening lets students who have not started begin."}
              </p>
              <form
                className={s.searchRow}
                onSubmit={(e) => (
                  e.preventDefault(),
                  void patch(
                    { title: rename.trim() },
                    `Renamed to ${rename.trim()}.`,
                  )
                )}
              >
                <label className={s.field}>
                  Test name
                  <input
                    value={rename}
                    onChange={(e) => setRename(e.target.value)}
                    required
                    maxLength={120}
                  />
                </label>
                <button type="submit" className="btn btn-secondary">
                  Rename
                </button>
              </form>
              <h4 className={s.h3}>Results per student</h4>
              {detail.students.length === 0 ? (
                <p className={s.muted}>No students in this class yet.</p>
              ) : (
                <ul className={t.list}>
                  {detail.students.map((st) => (
                    <li key={st.studentId} className={t.item}>
                      <p className={s.rowTitle}>{st.firstName}</p>
                      <p className={s.rowMeta}>
                        {!st.startedAt
                          ? "Not started"
                          : !st.done
                            ? `In progress, ${st.answered} of ${detail.items.length} answered`
                            : `Handed in: ${st.score ?? 0} of 100`}
                      </p>
                      {st.startedAt && (
                        <ul className={s.goals}>
                          {detail.items.map((it, i) => (
                            <li key={it.practiceId}>
                              Task {i + 1}:{" "}
                              {st.scores[it.practiceId] === undefined
                                ? "missing (not answered)"
                                : `score ${st.scores[it.practiceId]}`}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <section
                className={t.apart}
                aria-label={`Delete ${detail.title}`}
              >
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => (setAsking(IDLE), setAsk(true))}
                >
                  Delete {detail.title}
                </button>
              </section>
              <Confirm
                open={ask}
                title={`Delete ${detail.title}?`}
                keepLabel="Keep it"
                confirmLabel="Yes, delete"
                state={asking}
                onKeep={() => setAsk(false)}
                onConfirm={() => void remove()}
              >
                <p>
                  The test, {detail.started} attempt
                  {detail.started === 1 ? "" : "s"} and every answer are deleted
                  for good. Prompts: {detail.practiceIds.map(prompt).join("; ")}
                  .
                </p>
              </Confirm>
            </section>
          )}
        </>
      )}
    </div>
  );
}
