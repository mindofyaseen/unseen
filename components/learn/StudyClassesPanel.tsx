"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { EXAM_LIMITS, LEVELS, TOPICS } from "@unseen/curriculum";

/**
 * Study classes and accessible tests for a signed-in teacher (F40, F47). A class has a code that
 * students type with their first name; the teacher sees each student's mastery and the topics the
 * class finds hard, and builds timed tests from curriculum practice tasks with an extra time share
 * for every student (50 percent by default). Everything goes through the study class routes,
 * which check that the class belongs to this teacher.
 */

interface ClassRow {
  code: string;
  title: string;
  open: boolean;
  createdAt: string;
  students: number;
}
interface ClassDetail {
  code: string;
  title: string;
  open: boolean;
  students: { id: string; firstName: string; joinedAt: string; lastSeenAt: string; topicsMastered: number; topics: { topicId: string; title: string; stage: string; mastered: number; of: number }[] }[];
  topics: { topicId: string; title: string; practising: number; mastered: number }[];
}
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
  items: { topicId: string; practiceId: string; title: string; prompt: string }[];
  students: { studentId: string; firstName: string; startedAt: string | null; finishedAt: string | null; done: boolean; answered: number; score: number | null }[];
}

async function call<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T | null }> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as T | null;
  return { ok: !!res?.ok, status: res?.status ?? 0, body };
}

export default function StudyClassesPanel({ setMessage }: { setMessage: (m: string) => void }) {
  const [classes, setClasses] = useState<ClassRow[] | null>(null);
  const [title, setTitle] = useState("");
  const [code, setCode] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await call<{ classes: ClassRow[] }>("/api/study-classes");
    setClasses(r.body?.classes ?? []);
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (live) await load();
    })();
    return () => {
      live = false;
    };
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const r = await call<{ code: string; error?: string }>("/api/study-classes", { method: "POST", body: JSON.stringify({ title: title.trim() }) });
    if (!r.ok || !r.body?.code) {
      setMessage(r.body?.error === "teacher_profile_required" ? "Create your teacher profile first." : "The class could not be created. Please try again.");
      return;
    }
    setMessage(`Class created. The code is ${r.body.code.split("").join(" ")}. Give it to your students with the link /learn/class.`);
    setTitle("");
    setCode(r.body.code);
    await load();
  }

  return (
    <section aria-labelledby="study-h">
      <h2 id="study-h">Study classes and tests</h2>
      <p>
        Students join at <Link href="/learn/class">/learn/class</Link> with the class code and their first name. Their practice results come here, and you can set timed tests with extra
        time.
      </p>
      <form onSubmit={(e) => void create(e)}>
        <p>
          <label>
            New class name <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required placeholder="Grade 11 maths, section B" />
          </label>{" "}
          <button type="submit">Create class</button>
        </p>
      </form>
      {classes === null ? (
        <p>Loading classes.</p>
      ) : classes.length === 0 ? (
        <p>No study classes yet.</p>
      ) : (
        <ul>
          {classes.map((c) => (
            <li key={c.code}>
              <button type="button" onClick={() => setCode(c.code)} aria-pressed={code === c.code}>
                {c.title}
              </button>{" "}
              code {c.code}, {c.students} student{c.students === 1 ? "" : "s"}, {c.open ? "open" : "closed to new students"}
            </li>
          ))}
        </ul>
      )}
      {code && <ClassView key={code} code={code} setMessage={setMessage} onChanged={() => void load()} onDeleted={() => setCode(null)} />}
    </section>
  );
}

function ClassView({ code, setMessage, onChanged, onDeleted }: { code: string; setMessage: (m: string) => void; onChanged: () => void; onDeleted: () => void }) {
  const [detail, setDetail] = useState<ClassDetail | null>(null);
  const [tests, setTests] = useState<TestRow[] | null>(null);
  const [testId, setTestId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const base = `/api/study-classes/${encodeURIComponent(code)}`;

  const load = useCallback(async () => {
    const [d, t] = await Promise.all([call<ClassDetail>(base), call<{ tests: TestRow[] }>(`${base}/tests`)]);
    setDetail(d.body);
    setTests(t.body?.tests ?? []);
  }, [base]);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (live) await load();
    })();
    return () => {
      live = false;
    };
  }, [load]);

  async function toggleOpen() {
    if (!detail) return;
    await call(base, { method: "PATCH", body: JSON.stringify({ open: !detail.open }) });
    setMessage(detail.open ? "The class is closed to new students." : "The class is open to new students.");
    await load();
    onChanged();
  }

  async function removeStudent(id: string, name: string) {
    await call(`${base}/students/${id}`, { method: "DELETE" });
    setConfirm(null);
    setMessage(`${name} and their results were removed.`);
    await load();
    onChanged();
  }

  async function deleteClass() {
    await call(base, { method: "DELETE" });
    setMessage("The class, its students and their results were deleted.");
    onChanged();
    onDeleted();
  }

  if (!detail) return <p>Loading the class.</p>;
  return (
    <section aria-labelledby="class-h">
      <h3 id="class-h">
        {detail.title} (code {detail.code})
      </h3>
      <p>
        <button type="button" onClick={() => void toggleOpen()}>
          {detail.open ? "Close to new students" : "Open to new students"}
        </button>{" "}
        {confirm === "class" ? (
          <>
            <button type="button" onClick={() => void deleteClass()}>
              Yes, delete the class and every result
            </button>{" "}
            <button type="button" onClick={() => setConfirm(null)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirm("class")}>
            Delete the class
          </button>
        )}
      </p>

      <h4>Where the class needs help</h4>
      {detail.topics.length === 0 ? (
        <p>No practice yet.</p>
      ) : (
        <table>
          <caption className="sr-only">Topics practised in this class</caption>
          <thead>
            <tr>
              <th scope="col">Topic</th>
              <th scope="col">Still practising</th>
              <th scope="col">Mastered</th>
            </tr>
          </thead>
          <tbody>
            {detail.topics.map((t) => (
              <tr key={t.topicId}>
                <th scope="row">{t.title}</th>
                <td>{t.practising}</td>
                <td>{t.mastered}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h4>Students ({detail.students.length})</h4>
      {detail.students.length === 0 ? (
        <p>No one has joined yet. Students go to /learn/class and type the code {detail.code.split("").join(" ")}.</p>
      ) : (
        <ul>
          {detail.students.map((s) => (
            <li key={s.id}>
              {s.firstName}: {s.topicsMastered} topic{s.topicsMastered === 1 ? "" : "s"} mastered, {s.topics.length} practised.{" "}
              {confirm === s.id ? (
                <>
                  <button type="button" onClick={() => void removeStudent(s.id, s.firstName)}>
                    Yes, remove {s.firstName}
                  </button>{" "}
                  <button type="button" onClick={() => setConfirm(null)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirm(s.id)}>
                  Remove {s.firstName}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h4>Tests</h4>
      {tests && tests.length > 0 && (
        <ul>
          {tests.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setTestId(t.id)} aria-pressed={testId === t.id}>
                {t.title}
              </button>{" "}
              {t.practiceIds.length} tasks, {t.minutes} minutes plus {t.extraPct} percent ({t.totalMinutes} in all), {t.open ? "open" : "closed"}, {t.started} started,{" "}
              {t.finished} handed in
            </li>
          ))}
        </ul>
      )}
      {testId && <TestView key={testId} base={base} id={testId} setMessage={setMessage} onChanged={() => void load()} onDeleted={() => setTestId(null)} />}
      <NewTest base={base} setMessage={setMessage} onCreated={(id) => void load().then(() => setTestId(id))} />
    </section>
  );
}

function NewTest({ base, setMessage, onCreated }: { base: string; setMessage: (m: string) => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(20);
  const [extra, setExtra] = useState<number>(EXAM_LIMITS.defaultExtraPct);
  const [topicId, setTopicId] = useState(TOPICS[0]!.id);
  const [chosen, setChosen] = useState<string[]>([]);
  const topic = TOPICS.find((t) => t.id === topicId)!;
  const max = EXAM_LIMITS.maxItems;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (chosen.length === 0) {
      setMessage("Choose at least one task for the test.");
      return;
    }
    const r = await call<{ id: string; error?: string }>(`${base}/tests`, {
      method: "POST",
      body: JSON.stringify({ title: title.trim(), practiceIds: chosen, minutes, extraPct: extra }),
    });
    if (!r.ok || !r.body?.id) {
      setMessage("The test could not be created. Check the fields and try again.");
      return;
    }
    setMessage(`Test created with ${chosen.length} tasks. Students see it on their class page.`);
    setTitle("");
    setChosen([]);
    onCreated(r.body.id);
  }

  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= max ? c : [...c, id]));
  const promptOf = (pid: string) => {
    for (const t of TOPICS) {
      const p = t.practice.find((x) => x.id === pid);
      if (p) return `${t.title}: ${p.task.prompt}`;
    }
    return pid;
  };

  return (
    <form onSubmit={(e) => void create(e)} aria-labelledby="newtest-h">
      <h4 id="newtest-h">New test</h4>
      <p>
        <label>
          Test name <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="Quadratics check" />
        </label>
      </p>
      <p>
        <label>
          Minutes{" "}
          <input type="number" min={1} max={EXAM_LIMITS.maxMinutes} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} required />
        </label>{" "}
        <label>
          Extra time for every student, percent{" "}
          <input type="number" min={0} max={EXAM_LIMITS.maxExtraPct} value={extra} onChange={(e) => setExtra(Number(e.target.value))} required />
        </label>
      </p>
      <p>
        In all: {Math.round(minutes * (1 + extra / 100))} minutes. Tasks chosen: {chosen.length} of at most {max}.
      </p>
      <p>
        <label>
          Topic{" "}
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)}>
            {LEVELS.map((l) => (
              <optgroup key={l.id} label={l.title}>
                {TOPICS.filter((t) => t.level === l.id).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </p>
      <fieldset>
        <legend>Tasks in {topic.title}</legend>
        {topic.practice.map((p) => (
          <p key={p.id}>
            <label>
              <input type="checkbox" checked={chosen.includes(p.id)} onChange={() => toggle(p.id)} disabled={!chosen.includes(p.id) && chosen.length >= max} /> {p.task.prompt}
            </label>
          </p>
        ))}
      </fieldset>
      {chosen.length > 0 && (
        <ol aria-label="Tasks in this test">
          {chosen.map((pid) => (
            <li key={pid}>
              {promptOf(pid)}{" "}
              <button type="button" onClick={() => toggle(pid)}>
                Remove
              </button>
            </li>
          ))}
        </ol>
      )}
      <p>
        <button type="submit">Create the test</button>
      </p>
    </form>
  );
}

function TestView({ base, id, setMessage, onChanged, onDeleted }: { base: string; id: string; setMessage: (m: string) => void; onChanged: () => void; onDeleted: () => void }) {
  const [detail, setDetail] = useState<TestDetail | null>(null);
  const [confirm, setConfirm] = useState(false);
  const url = `${base}/tests/${id}`;

  const load = useCallback(async () => {
    const r = await call<TestDetail>(url);
    setDetail(r.body);
  }, [url]);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (live) await load();
    })();
    return () => {
      live = false;
    };
  }, [load]);

  if (!detail) return <p>Loading the test.</p>;
  return (
    <section aria-labelledby="test-h">
      <h4 id="test-h">Results: {detail.title}</h4>
      <p>
        <button
          type="button"
          onClick={() =>
            void call(url, { method: "PATCH", body: JSON.stringify({ open: !detail.open }) }).then(() => {
              setMessage(detail.open ? "The test is closed. Students who started keep their time." : "The test is open.");
              void load();
              onChanged();
            })
          }
        >
          {detail.open ? "Close the test" : "Open the test"}
        </button>{" "}
        <button type="button" onClick={() => void load()}>
          Refresh results
        </button>{" "}
        {confirm ? (
          <>
            <button
              type="button"
              onClick={() =>
                void call(url, { method: "DELETE" }).then(() => {
                  setMessage("The test and every answer were deleted.");
                  onChanged();
                  onDeleted();
                })
              }
            >
              Yes, delete the test and every answer
            </button>{" "}
            <button type="button" onClick={() => setConfirm(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirm(true)}>
            Delete the test
          </button>
        )}
      </p>
      {detail.students.length === 0 ? (
        <p>No student has started this test yet.</p>
      ) : (
        <table>
          <caption className="sr-only">Results for {detail.title}</caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Status</th>
              <th scope="col">Answered</th>
              <th scope="col">Score</th>
            </tr>
          </thead>
          <tbody>
            {detail.students.map((s) => (
              <tr key={s.studentId}>
                <th scope="row">{s.firstName}</th>
                <td>{s.done ? "Handed in" : s.startedAt ? "Working" : "Not started"}</td>
                <td>
                  {s.answered} of {detail.items.length}
                </td>
                <td>{s.done && s.score !== null ? s.score : "Not yet"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
