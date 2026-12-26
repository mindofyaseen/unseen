"use client";

import { focusSoon } from "@/components/ui/focus";
import { MathText } from "@/components/ui/MathText";
import { useCallback, useEffect, useState } from "react";
import { StageMark } from "@/components/learn/Rows";
import { Confirm } from "@/components/ui/Confirm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { call } from "./api";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

export interface ClassRow {
  code: string;
  title: string;
  open: boolean;
  students: number;
}
interface ClassDetail {
  code: string;
  title: string;
  open: boolean;
  students: {
    id: string;
    firstName: string;
    lastSeenAt: string | null;
    topicsMastered: number;
    topics: {
      topicId: string;
      title: string;
      stage: string;
      mastered: number;
      of: number;
    }[];
  }[];
  topics: {
    topicId: string;
    title: string;
    practising: number;
    mastered: number;
  }[];
}

/** The teacher's study classes, shared by the Study classes and Tests sections. */
export function useClasses() {
  const [classes, setClasses] = useState<ClassRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const r = await call<{ classes: ClassRow[] }>("GET", "/api/study-classes");
    if (r.ok) setClasses(r.data.classes);
    setError(r.ok ? null : r.error);
  }, []);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => live && void reload());
    return () => {
      live = false;
    };
  }, [reload]);
  return { classes, error, reload };
}

/** Pick a class: the heading changes first, and the old results are cleared before the new load. */
export function ClassPicker({
  classes,
  code,
  onPick,
}: {
  classes: ClassRow[] | null;
  code: string | null;
  onPick: (code: string | null) => void;
}) {
  return (
    <label className={s.field}>
      Pick a class
      <select
        id="class-picker"
        value={code ?? ""}
        onChange={(e) => onPick(e.target.value || null)}
      >
        <option value="">
          {classes?.length ? "Choose a class" : "No classes yet"}
        </option>
        {classes?.map((c) => (
          <option key={c.code} value={c.code}>
            {c.title} ({c.students} student{c.students === 1 ? "" : "s"})
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Study classes (design plan, "Teacher / study classes and tests"): Create class and Pick a class, then
 * the chosen class above everything else: its code, Open or Close to new students, Rename, Refresh
 * results, students and progress (each row expands) and the overview by topic with counts. Removing a
 * student names both; Delete the class offers Keep it or Yes, delete.
 */
export function StudySection({
  code,
  onPick,
  classes,
  reloadClasses,
}: {
  code: string | null;
  onPick: (code: string | null) => void;
  classes: ClassRow[] | null;
  reloadClasses: () => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState<ClassDetail | null>(null);
  const [name, setName] = useState("");
  const [state, setState] = useState<RequestState>(IDLE);
  const [ask, setAsk] = useState<
    { kind: "student"; id: string; name: string } | { kind: "class" } | null
  >(null);
  const [asking, setAsking] = useState<RequestState>(IDLE);

  const load = useCallback(async (c: string) => {
    setState({ kind: "pending", label: "Updating the results" });
    const r = await call<ClassDetail>("GET", `/api/study-classes/${c}`);
    if (!r.ok)
      return setState({
        kind: "stale",
        note: `${r.error} The last results are kept.`,
      });
    setDetail(r.data);
    setName(r.data.title);
    setState(IDLE);
  }, []);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => {
      if (!live) return;
      setDetail(null);
      if (code) void load(code);
    });
    return () => {
      live = false;
    };
  }, [code, load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setState({ kind: "pending", label: "Creating the class" });
    const r = await call<{ code: string }>("POST", "/api/study-classes", {
      title: title.trim(),
    });
    if (!r.ok)
      return setState({
        kind: "error",
        message: `The class was not created. ${r.error}`,
      });
    setTitle("");
    await reloadClasses();
    onPick(r.data.code);
    setState({
      kind: "done",
      label: "Created",
      detail: `Students join with the code ${r.data.code}.`,
    });
  }

  async function patch(
    change: { title?: string; open?: boolean },
    done: string,
  ) {
    if (!detail) return;
    const r = await call("PATCH", `/api/study-classes/${detail.code}`, change);
    if (!r.ok)
      return setState({
        kind: "error",
        message: `${detail.title} is unchanged. ${r.error}`,
      });
    setDetail({ ...detail, ...change });
    await reloadClasses();
    setState({ kind: "done", label: "Saved", detail: done });
  }

  async function confirm() {
    if (!detail || !ask) return;
    setAsking({
      kind: "pending",
      label:
        ask.kind === "class" ? "Deleting the class" : `Removing ${ask.name}`,
    });
    const r =
      ask.kind === "class"
        ? await call("DELETE", `/api/study-classes/${detail.code}`)
        : await call(
            "DELETE",
            `/api/study-classes/${detail.code}/students/${ask.id}`,
          );
    if (!r.ok)
      return setAsking({
        kind: "error",
        message: `Nothing changed. ${r.error}`,
      });
    setAsk(null);
    if (ask.kind === "class") {
      onPick(null);
      await reloadClasses();
      setState({
        kind: "done",
        label: "Deleted",
        detail: `${detail.title} and every result in it are deleted.`,
      });
      focusSoon(() => document.getElementById("class-picker"));
    } else {
      await load(detail.code);
      setState({
        kind: "done",
        label: "Removed",
        detail: `${ask.name} left ${detail.title}; their results are deleted.`,
      });
    }
  }

  return (
    <div className={t.stack}>
      <h2 className={s.h2}>
        {detail ? `Study class: ${detail.title}` : "Study classes"}
      </h2>
      <p className={s.muted}>
        A study class stays with your students for weeks: their topics, practice
        and tests. A live class is one lesson.
      </p>
      <div className={t.split}>
        <ClassPicker classes={classes} code={code} onPick={onPick} />
        <form className={t.form} onSubmit={(e) => void create(e)}>
          <label className={s.field}>
            New class name
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={120}
              placeholder="Year 10 maths"
            />
          </label>
          <p className={s.row}>
            <button type="submit" className="btn btn-secondary">
              Create class
            </button>
          </p>
        </form>
      </div>
      <RequestStatus state={state} />

      {detail && (
        <>
          <p className={t.liveCode}>
            Code <strong className={t.code}>{detail.code}</strong>
            <span>
              {detail.open ? "Open to new students" : "Closed to new students"}
            </span>
          </p>
          <p className={s.row}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                void patch(
                  { open: !detail.open },
                  detail.open
                    ? "No new students can join. Students already in keep practising."
                    : "New students can join with the code.",
                )
              }
            >
              {detail.open ? "Close to new students" : "Open to new students"}
            </button>
            <button
              type="button"
              className="btn-link"
              onClick={() => void load(detail.code)}
            >
              Refresh results
            </button>
          </p>
          <form
            className={s.searchRow}
            onSubmit={(e) => (
              e.preventDefault(),
              void patch({ title: name.trim() }, `Renamed to ${name.trim()}.`)
            )}
          >
            <label className={s.field}>
              Class name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
              />
            </label>
            <button type="submit" className="btn btn-secondary">
              Rename
            </button>
          </form>

          <section aria-labelledby="students-h">
            <h3 id="students-h" className={s.h3}>
              Students and progress ({detail.students.length})
            </h3>
            {detail.students.length === 0 ? (
              <p className={s.muted}>
                No students yet. Give them the code {detail.code}.
              </p>
            ) : (
              <ul className={t.list}>
                {detail.students.map((st) => (
                  <li key={st.id} className={t.item}>
                    <details>
                      <summary>
                        <strong>{st.firstName}</strong>: {st.topicsMastered}{" "}
                        topic{st.topicsMastered === 1 ? "" : "s"} mastered
                        {st.lastSeenAt
                          ? `, last seen ${new Date(st.lastSeenAt).toLocaleDateString()}`
                          : ""}
                      </summary>
                      <ul className={t.list}>
                        {st.topics.map((tp) => (
                          <li key={tp.topicId} className={s.rowMeta}>
                            <span>
                              <MathText text={tp.title} />
                            </span>
                            <StageMark stage={tp.stage} />
                            <span>
                              {tp.mastered} of {tp.of} tasks mastered
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className={t.manage}>
                        <button
                          type="button"
                          className="btn-link"
                          onClick={() => (
                            setAsking(IDLE),
                            setAsk({
                              kind: "student",
                              id: st.id,
                              name: st.firstName,
                            })
                          )}
                        >
                          Remove {st.firstName} from {detail.title}
                        </button>
                      </p>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {detail.topics.length > 0 && (
            <table className={t.table}>
              <caption className={s.h3}>By topic</caption>
              <thead>
                <tr>
                  <th scope="col">Topic</th>
                  <th scope="col">Practising</th>
                  <th scope="col">Mastered</th>
                </tr>
              </thead>
              <tbody>
                {detail.topics.map((tp) => (
                  <tr key={tp.topicId}>
                    <th scope="row">
                      <MathText text={tp.title} />
                    </th>
                    <td>{tp.practising}</td>
                    <td>{tp.mastered}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <section className={t.apart} aria-labelledby="class-manage-h">
            <h3 id="class-manage-h" className={s.h3}>
              Delete {detail.title}
            </h3>
            <p className={s.row}>
              <button
                type="button"
                className="btn-link"
                onClick={() => (setAsking(IDLE), setAsk({ kind: "class" }))}
              >
                Delete the class
              </button>
            </p>
          </section>
        </>
      )}
      <Confirm
        open={!!ask}
        title={
          ask?.kind === "class"
            ? `Delete ${detail?.title}?`
            : `Remove ${ask?.kind === "student" ? ask.name : ""} from ${detail?.title}?`
        }
        keepLabel="Keep it"
        confirmLabel={ask?.kind === "class" ? "Yes, delete" : "Yes, remove"}
        state={asking}
        onKeep={() => setAsk(null)}
        onConfirm={() => void confirm()}
      >
        <p>
          {ask?.kind === "class"
            ? `Every student, result, test and answer in ${detail?.title} is deleted for good. Students lose access straight away.`
            : `${ask?.kind === "student" ? ask.name : ""} and their results in ${detail?.title} are deleted. They can join again with the code.`}
        </p>
      </Confirm>
    </div>
  );
}
