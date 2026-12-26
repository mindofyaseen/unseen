"use client";

import { focusSoon } from "@/components/ui/focus";
import { named } from "@/components/ui/named";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioRenderer,
  HomeworkSession,
  buildReplay,
  type GradeResult,
  type HomeworkAction,
} from "@unseen/engine";
import type { TactileDoc, Task } from "@unseen/tactile-schema";
import { Figure } from "@/components/lab/Figure";
import { num } from "@/components/lab/format";
import { Confirm } from "@/components/ui/Confirm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { engineAt, keyPointName } from "@/scenes/lab/plot";
import { call } from "./api";
import { DiagramPicker } from "./DiagramPicker";
import { KINDS, buildTask, parsePoint, type Kind } from "./homeworkTarget";
import { PRESETS, docOf, type DiagramRow } from "./library";
import { playActions } from "./replay";
import type { useAccount } from "./useAccount";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

type P2 = [number, number];
interface AssignmentRow {
  id: string;
  code: string;
  title: string;
  open: boolean;
  doc: TactileDoc;
  task: Task;
  due_at: string | null;
}
interface SubmissionRow {
  id: string;
  student_name: string;
  score: number;
  feedback: GradeResult;
  actions: HomeworkAction[];
  duration_ms: number;
  created_at: string;
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const spaced = (code: string) => code.split("").join(" ");

/**
 * Homework (design plan, "Teacher / homework and live class"): Title and Diagram lead to a stable
 * preview where required marks are diamonds; points can be chosen from the key points or typed; the
 * correct values and the due date stay teacher-only; an unreachable point is flagged on its own row.
 * Create homework returns a code to copy with a short instruction for students. Each assignment can
 * be closed or reopened and its submissions listed, replayed by sound and deleted behind a named
 * confirmation.
 */
export function HomeworkSection({
  account,
  library,
}: {
  account: ReturnType<typeof useAccount>;
  library: DiagramRow[] | null;
}) {
  const [source, setSource] = useState(`preset:${PRESETS[0]!.doc.id}`);
  const [kind, setKind] = useState<Kind>("mark_points");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [points, setPoints] = useState<P2[]>([]);
  const [typed, setTyped] = useState("");
  const [values, setValues] = useState<Record<string, number>>({});
  const [due, setDue] = useState("");
  const [rows, setRows] = useState<Record<number, string>>({});
  const [state, setState] = useState<RequestState>(IDLE);
  const [made, setMade] = useState<{ code: string; title: string } | null>(
    null,
  );
  const [copied, setCopied] = useState<RequestState>(IDLE);
  const [list, setList] = useState<AssignmentRow[] | null>(null);
  const codeRef = useRef<HTMLElement>(null);
  const doc = docOf(source, library);
  const keyPoints = doc
    ? engineAt(doc, Object.fromEntries(doc.params.map((p) => [p.id, p.value])))
        .landmarks
    : [];

  const reload = useCallback(async () => {
    const c = account.client();
    if (!c) return;
    const { data } = await c
      .from("assignments")
      .select("id, code, title, open, doc, task, due_at")
      .order("created_at", { ascending: false });
    setList((data as AssignmentRow[] | null) ?? []);
  }, [account]);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => live && void reload());
    return () => {
      live = false;
    };
  }, [reload]);

  const togglePoint = (p: P2) =>
    setPoints((list) =>
      list.some((q) => q[0] === p[0] && q[1] === p[1])
        ? list.filter((q) => q[0] !== p[0] || q[1] !== p[1])
        : kind === "move_landmark"
          ? [p]
          : [...list, p],
    );

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!doc) return;
    const built = buildTask(doc, { kind, prompt, points, values });
    if (!built.ok) {
      setRows(built.rows);
      return setState({ kind: "error", message: built.errors.join(" ") });
    }
    setRows({});
    setState({ kind: "pending", label: "Creating the homework" });
    const r = await call<{ code: string }>("POST", "/api/assignments", {
      title: title.trim() || doc.meta.title,
      doc: built.doc,
      task: built.task,
      ...(due ? { dueAt: new Date(due).toISOString() } : {}),
    });
    if (!r.ok)
      return setState({
        kind: "error",
        message: `Homework was not created. ${r.error}`,
      });
    setMade({ code: r.data.code, title: title.trim() || doc.meta.title });
    setState({
      kind: "done",
      label: "Created",
      detail: `The code is ${spaced(r.data.code)}.`,
    });
    setTitle("");
    setPrompt("");
    setPoints([]);
    await reload();
    focusSoon(() => codeRef.current);
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied({ kind: "done", label: "Copied", detail: code });
    } catch {
      const sel = getSelection();
      if (codeRef.current && sel) {
        sel.selectAllChildren(codeRef.current);
        setCopied({
          kind: "error",
          message:
            "Copying was not allowed. The code is selected: copy it with your keyboard.",
        });
      }
    }
  }

  async function toggle(a: AssignmentRow) {
    const c = account.client();
    const { error } = (await c
      ?.from("assignments")
      .update({ open: !a.open })
      .eq("id", a.id)) ?? { error: true };
    setState(
      error
        ? { kind: "error", message: `${a.title} is unchanged.` }
        : {
            kind: "done",
            label: a.open ? "Closed" : "Open",
            detail: `${a.title} ${a.open ? "no longer takes answers" : "takes answers again"}.`,
          },
    );
    await reload();
  }

  return (
    <div className={t.stack}>
      <h2 className={s.h2}>Homework</h2>
      <form
        className={t.builder}
        onSubmit={(e) => void create(e)}
        aria-label="New homework"
      >
        <div className={t.form}>
          <label className={s.field}>
            Title
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder={doc?.meta.title}
            />
          </label>
          <DiagramPicker
            id="hw-diagram"
            value={source}
            onChange={(v) => {
              setSource(v);
              setPoints([]);
              setValues({});
              setRows({});
            }}
            library={library}
          />
          <label className={s.field}>
            What students do
            <select
              value={kind}
              onChange={(e) => (setKind(e.target.value as Kind), setPoints([]))}
            >
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          {(kind === "move_landmark" || kind === "mark_points") && doc && (
            <fieldset className={t.fieldset}>
              <legend>
                {kind === "move_landmark"
                  ? "The point students must find"
                  : "Points students must mark"}{" "}
                (only you see these)
              </legend>
              {keyPoints.map((k, i) => {
                const on = points.some(
                  (q) => q[0] === k.at[0] && q[1] === k.at[1],
                );
                return (
                  <label key={i} className={t.check}>
                    <input
                      type={kind === "move_landmark" ? "radio" : "checkbox"}
                      name="hw-point"
                      checked={on}
                      onChange={() => togglePoint([k.at[0], k.at[1]])}
                    />
                    {keyPointName(k.kind)} at {num(k.at[0])}, {num(k.at[1])}
                  </label>
                );
              })}
              <div className={s.searchRow}>
                <label className={s.field}>
                  Or type a point (x, y)
                  <input
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder="2, -1"
                    inputMode="decimal"
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    const p = parsePoint(typed);
                    if (!p)
                      return setState({
                        kind: "error",
                        message:
                          "Type a point as two numbers, for example 2, -1.",
                      });
                    togglePoint(p);
                    setTyped("");
                  }}
                >
                  Add point
                </button>
              </div>
              {points.length > 0 && (
                <ol className={t.targets}>
                  {points.map((p, i) => (
                    <li
                      key={`${p[0]},${p[1]}`}
                      data-problem={rows[i] ? "" : undefined}
                    >
                      {num(p[0])}, {num(p[1])}
                      {rows[i] && (
                        <span className={t.problem}> {rows[i]}</span>
                      )}{" "}
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => togglePoint(p)}
                      >
                        Remove point {i + 1}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </fieldset>
          )}
          {kind === "set_params" && doc && (
            <fieldset className={t.fieldset}>
              <legend>Correct values (only you see these)</legend>
              {doc.params.length === 0 && (
                <p className={s.muted}>
                  This diagram has no values. Choose the projectile, the wave or
                  the tangent.
                </p>
              )}
              {doc.params.map((q) => (
                <label key={q.id} className={s.field}>
                  {q.label} ({q.min} to {q.max})
                  <input
                    type="number"
                    min={q.min}
                    max={q.max}
                    step={q.step}
                    value={values[q.id] ?? q.value}
                    onChange={(e) =>
                      setValues((v) => ({
                        ...v,
                        [q.id]: Number(e.target.value),
                      }))
                    }
                  />
                </label>
              ))}
            </fieldset>
          )}
          {kind === "connect" && (
            <p className={s.muted}>
              Students get the junctions only and rebuild every connection, by
              keys or by name.
            </p>
          )}
          <label className={s.field}>
            Instructions for students
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={1000}
              placeholder="Written for you when empty"
            />
          </label>
          <label className={s.field}>
            Due (optional, your time zone: {zone()})
            <input
              type="datetime-local"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <p className={s.row}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={state.kind === "pending"}
            >
              Create homework
            </button>
          </p>
          <RequestStatus state={state} />
        </div>
        {doc && (
          <figure className={t.preview}>
            <figcaption className={s.muted}>
              Preview: {doc.meta.title}. Diamonds are the answers, shown only to
              you.
            </figcaption>
            <Figure
              doc={doc}
              marks={
                kind === "move_landmark" || kind === "mark_points"
                  ? points
                  : undefined
              }
            />
          </figure>
        )}
      </form>

      {made && (
        <div className={t.card} aria-labelledby="hw-made-h">
          <h3 id="hw-made-h" className={s.h3}>
            {made.title}
          </h3>
          <p>
            Code:{" "}
            <strong
              ref={codeRef}
              tabIndex={-1}
              className={t.code}
              aria-label={spaced(made.code)}
            >
              {made.code}
            </strong>
          </p>
          <p className={s.row}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void copy(made.code)}
            >
              Copy code
            </button>
          </p>
          <RequestStatus state={copied} />
          <p className={s.muted}>
            Tell students: open Homework on Unseen, or{" "}
            {typeof location !== "undefined" ? location.origin : ""}
            /homework?code={made.code}, and type the code.
          </p>
        </div>
      )}

      <h3 className={s.h3}>My homework</h3>
      {list === null ? (
        <p className={s.muted}>Loading your homework.</p>
      ) : list.length === 0 ? (
        <p className={s.muted}>No homework yet. Create one above.</p>
      ) : (
        <ul className={t.list}>
          {list.map((a) => (
            <li key={a.id} className={t.item}>
              <p className={s.rowTitle}>{a.title}</p>
              <p className={s.rowMeta}>
                <span className="mono" aria-label={`Code ${spaced(a.code)}`}>
                  {a.code}
                </span>
                <span>{a.open ? "Open" : "Closed"}</span>
                {a.due_at && (
                  <span>
                    Due{" "}
                    {new Date(a.due_at).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                )}
              </p>
              <p className={s.row}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void toggle(a)}
                  {...named(a.open ? "Close" : "Reopen", a.title)}
                />
              </p>
              <Submissions account={account} assignment={a} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One assignment's submissions: a stable row per learner, replay by sound, and a named delete. */
function Submissions({
  account,
  assignment,
}: {
  account: ReturnType<typeof useAccount>;
  assignment: AssignmentRow;
}) {
  const [rows, setRows] = useState<SubmissionRow[] | null>(null);
  const [replay, setReplay] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [del, setDel] = useState<RequestState>(IDLE);
  const load = async () => {
    const c = account.client();
    const { data } = (await c
      ?.from("submissions")
      .select(
        "id, student_name, score, feedback, actions, duration_ms, created_at",
      )
      .eq("assignment_id", assignment.id)
      .order("created_at", { ascending: true })) ?? { data: [] };
    setRows((data as SubmissionRow[] | null) ?? []);
  };
  const names = rows ? [...new Set(rows.map((r) => r.student_name))] : [];

  async function deleteFor(name: string) {
    setDel({ kind: "pending", label: `Deleting ${name}'s submissions` });
    const r = await call<{ deleted: number }>(
      "DELETE",
      `/api/assignments/${assignment.code}/submissions`,
      { studentName: name },
    );
    if (!r.ok)
      return setDel({
        kind: "error",
        message: `Nothing was deleted. ${r.error}`,
      });
    setAsk(null);
    setDel({
      kind: "done",
      label: "Deleted",
      detail: `${r.data.deleted} submission${r.data.deleted === 1 ? "" : "s"} from ${name}.`,
    });
    await load();
  }

  if (rows === null)
    return (
      <p>
        <button
          type="button"
          className="btn-link"
          onClick={() => void load()}
          {...named("Show submissions", assignment.title)}
        />
      </p>
    );
  return (
    <div className={t.sub}>
      <p className={s.row}>
        <strong>
          {rows.length} submission{rows.length === 1 ? "" : "s"}
        </strong>
        <button type="button" className="btn-link" onClick={() => void load()}>
          Refresh
        </button>
      </p>
      <ul className={t.list}>
        {rows.map((r) => (
          <li key={r.id}>
            <p>
              {r.student_name}:{" "}
              {r.feedback.graded ? `${r.score} out of 100` : "to review"},{" "}
              {Math.round(r.duration_ms / 1000)} seconds,{" "}
              {new Date(r.created_at).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
              .{" "}
              <button
                type="button"
                className="btn-link"
                aria-expanded={replay === r.id}
                onClick={() => setReplay(replay === r.id ? null : r.id)}
                {...named(replay === r.id ? "Hide" : "Review", r.student_name)}
              />
            </p>
            {replay === r.id && (
              <Replay doc={assignment.doc} task={assignment.task} row={r} />
            )}
          </li>
        ))}
      </ul>
      {names.length > 0 && (
        <div className={t.manage}>
          {names.map((n) => (
            <button
              key={n}
              type="button"
              className="btn-link"
              onClick={() => (setDel(IDLE), setAsk(n))}
            >
              Delete submissions from {n}
            </button>
          ))}
        </div>
      )}
      <RequestStatus state={del} />
      <Confirm
        open={!!ask}
        title={`Delete ${ask}'s submissions to ${assignment.title}?`}
        keepLabel="Keep them"
        confirmLabel="Yes, delete"
        state={del}
        onKeep={() => setAsk(null)}
        onConfirm={() => void deleteFor(ask!)}
      >
        <p>
          {rows.filter((r) => r.student_name === ask).length} submission
          {rows.filter((r) => r.student_name === ask).length === 1
            ? ""
            : "s"}{" "}
          from {ask} are deleted for good. Other students are not affected.
        </p>
      </Confirm>
    </div>
  );
}

/**
 * Replay by sound: the learner's saved path is played with the sounds they heard, long pauses
 * shortened; with no saved path it is "Play final marks". Stop replay ends at once.
 */
function Replay({
  doc,
  task,
  row,
}: {
  doc: TactileDoc;
  task: Task;
  row: SubmissionRow;
}) {
  const steps = buildReplay(doc, task, row.actions);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<AudioRenderer | null>(null);
  /** The replay that is heard now. Without one, its actions stop. */
  const heard = useRef<HomeworkSession | null>(null);
  useEffect(
    () => () => {
      heard.current = null;
      void audio.current?.close();
    },
    [],
  );
  const path = steps.length > 1;

  function stop() {
    heard.current = null;
    audio.current?.detach();
    setPlaying(false);
  }
  async function play() {
    audio.current ??= new AudioRenderer();
    await audio.current.start().catch(() => undefined);
    const session = new HomeworkSession(doc, task);
    heard.current = session;
    audio.current.attach(session.explorer);
    setPlaying(true);
    const going = () => heard.current === session;
    if (await playActions(session, row.actions, going)) stop();
  }

  return (
    <div className={t.replay}>
      <p>{row.feedback.summary}</p>
      <ul className={s.goals}>
        {row.feedback.items.map((i, k) => (
          <li key={k}>
            {i.ok ? "Right" : "Not yet"}: {i.message}
          </li>
        ))}
      </ul>
      <p className={s.row}>
        {playing ? (
          <button type="button" className="btn btn-secondary" onClick={stop}>
            Stop replay
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void play()}
          >
            {path ? "Replay by sound" : "Play final marks"}
          </button>
        )}
      </p>
      <details>
        <summary>The path, step by step ({steps.length})</summary>
        <ol className={s.goals}>
          {steps.map((st, i) => (
            <li key={i}>
              {(st.t / 1000).toFixed(1)} s: {st.text || "moved"}, at{" "}
              {num(st.cursor[0])}, {num(st.cursor[1])}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}
