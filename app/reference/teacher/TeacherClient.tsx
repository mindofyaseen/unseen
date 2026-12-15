"use client";

import { useEffect, useRef, useState } from "react";
import { parseTactileDoc, type Task, type TactileDoc } from "@unseen/tactile-schema";
import { Explorer, PRESET_CATEGORIES, buildReplay, drawBackTask, presets, speakPoint, type GradeResult, type HomeworkAction } from "@unseen/engine";
import { backend, friendlyError } from "@/lib/backend";
import { useVoice } from "../useVoice";
import type { CreateResponse, ClassSnapshot, SignalKind, TeacherEvent } from "@/lib/classroomProtocol";
import { LiveChannel, type LiveStatus } from "@/lib/liveChannel";
import DiagramCanvas from "../../_preview/DiagramCanvas";
import StudyClassesPanel from "@/components/learn/StudyClassesPanel";
import YourData from "@/components/privacy/YourData";

/**
 * Teacher reference page (F09, F13, F14): sign in, build the Open Tactile Library, set homework
 * and replay how each student solved it. Library and homework reads go through the Data API (RLS);
 * creating homework goes through a server route that validates the task and issues the code.
 */

type User = { id: string; email?: string; name?: string };
interface DiagramRow {
  id: string;
  title: string;
  subject: string;
  status: "draft" | "published";
  verification: "draft" | "ai_verified" | "teacher_verified";
  doc: TactileDoc;
}
interface AssignmentRow {
  id: string;
  code: string;
  title: string;
  open: boolean;
  doc: TactileDoc;
  task: Task;
  created_at: string;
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

const PRESET_DOCS = presets();

export default function TeacherClient() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [isTeacher, setIsTeacher] = useState<boolean | undefined>(undefined);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void backend()
      .auth.getSession()
      .then(({ data }) => setUser((data.session?.user as User | undefined) ?? null));
  }, []);

  useEffect(() => {
    if (!user) return;
    void backend()
      .from("teachers")
      .select("user_id")
      .maybeSingle()
      .then(({ data }) => setIsTeacher(Boolean(data)));
  }, [user]);

  async function signOut() {
    await backend().auth.signOut();
    setUser(null);
    setIsTeacher(undefined);
  }

  return (
    <main id="main">
      <h1>Teacher</h1>
      <p role="status">{message}</p>
      {user === undefined ? (
        <p>Checking sign-in.</p>
      ) : user === null ? (
        <SignIn onSignedIn={setUser} />
      ) : (
        <>
          <p>
            Signed in as {user.email ?? user.name}.{" "}
            <button type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </p>
          {isTeacher === undefined ? (
            <p>Loading your profile.</p>
          ) : !isTeacher ? (
            <Profile onDone={() => setIsTeacher(true)} defaultName={user.name ?? ""} />
          ) : (
            <>
              <Library setMessage={setMessage} />
              <Homework setMessage={setMessage} />
              <LiveClass setMessage={setMessage} />
              <StudyClassesPanel setMessage={setMessage} />
              <YourData
                setMessage={setMessage}
                onDeleted={() => {
                  void backend().auth.signOut().catch(() => {});
                  setUser(null);
                  setIsTeacher(undefined);
                }}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}

// ---------------------------------------------------------------- sign in

function SignIn({ onSignedIn }: { onSignedIn: (u: User) => void }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const auth = backend().auth;
    const result = mode === "up" ? await auth.signUp.email({ email, password, name }) : await auth.signIn.email({ email, password });
    setBusy(false);
    if (result.error) {
      setError(friendlyError(result.error));
      return;
    }
    const { data } = await auth.getSession();
    if (data.session?.user) onSignedIn(data.session.user as User);
    else setError("Check your email to verify your account, then sign in.");
  }

  return (
    <form onSubmit={(e) => void submit(e)} aria-labelledby="signin-h">
      <h2 id="signin-h">{mode === "in" ? "Sign in" : "Create a teacher account"}</h2>
      {mode === "up" && (
        <p>
          <label>
            Your name <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" />
          </label>
        </p>
      )}
      <p>
        <label>
          Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
      </p>
      <p>
        <label>
          Password{" "}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "up" ? "new-password" : "current-password"} />
        </label>
      </p>
      <button type="submit" disabled={busy}>
        {mode === "in" ? "Sign in" : "Create account"}
      </button>{" "}
      <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")}>
        {mode === "in" ? "I need an account" : "I already have an account"}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Profile({ onDone, defaultName }: { onDone: () => void; defaultName: string }) {
  const [name, setName] = useState(defaultName);
  const [school, setSchool] = useState("");
  const [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await backend().from("teachers").insert({ display_name: name.trim(), school: school.trim() || null });
    if (error) setError(friendlyError(error));
    else onDone();
  }
  return (
    <form onSubmit={(e) => void save(e)} aria-labelledby="profile-h">
      <h2 id="profile-h">Your teacher profile</h2>
      <p>A teacher profile lets you add diagrams to the library and set homework.</p>
      <p>
        <label>
          Name students see <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
        </label>
      </p>
      <p>
        <label>
          School (optional) <input value={school} onChange={(e) => setSchool(e.target.value)} maxLength={120} />
        </label>
      </p>
      <button type="submit">Save profile</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

// ---------------------------------------------------------------- library

function DocPicker({ value, onChange, extra }: { value: string; onChange: (id: string) => void; extra?: { id: string; title: string }[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {extra && extra.length > 0 && (
        <optgroup label="My library">
          {extra.map((d) => (
            <option key={d.id} value={`lib:${d.id}`}>
              {d.title}
            </option>
          ))}
        </optgroup>
      )}
      {PRESET_CATEGORIES.map((c) => (
        <optgroup key={c.id} label={c.title}>
          {PRESET_DOCS.filter((p) => p.category === c.id).map((p) => (
            <option key={p.doc.id} value={`preset:${p.doc.id}`}>
              {p.doc.meta.title}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function useMyDiagrams() {
  const [rows, setRows] = useState<DiagramRow[]>([]);
  const reload = async () => {
    const { data: s } = await backend().auth.getSession();
    const uid = s.session?.user.id;
    if (!uid) return;
    const { data } = await backend().from("diagrams").select("id, title, subject, status, verification, doc").eq("owner_id", uid).order("created_at", { ascending: false });
    setRows((data as DiagramRow[] | null) ?? []);
  };
  useEffect(() => {
    // Load on mount; every state update happens after the network await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    const h = () => void reload();
    window.addEventListener("unseen:library", h);
    return () => window.removeEventListener("unseen:library", h);
  }, []);
  return { rows, reload };
}

function Library({ setMessage }: { setMessage: (m: string) => void }) {
  const { rows, reload } = useMyDiagrams();
  const [source, setSource] = useState(`preset:${PRESET_DOCS[0]!.doc.id}`);
  const [jobId, setJobId] = useState("");
  const [error, setError] = useState("");

  async function add(doc: TactileDoc, verification: DiagramRow["verification"]) {
    const { error } = await backend()
      .from("diagrams")
      .insert({ title: doc.meta.title, subject: doc.meta.subject, summary: doc.narration?.summary?.slice(0, 500) ?? null, doc, verification });
    if (error) {
      setError(friendlyError(error));
      return;
    }
    setMessage(`Added ${doc.meta.title} to your library as a draft.`);
    await reload();
    window.dispatchEvent(new Event("unseen:library"));
  }

  async function addPreset() {
    const doc = PRESET_DOCS.find((p) => `preset:${p.doc.id}` === source)?.doc;
    if (doc) await add(doc, "draft");
  }

  async function addJob(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const job = (await fetch(`/api/ai/jobs/${encodeURIComponent(jobId.trim())}`).then((r) => r.json()).catch(() => null)) as { doc?: unknown; report?: { confidence?: string } } | null;
    const parsed = parseTactileDoc(job?.doc);
    if (!parsed.ok) {
      setError("That photo job has no finished diagram.");
      return;
    }
    await add(parsed.doc, job?.report?.confidence === "high" ? "ai_verified" : "draft");
  }

  async function update(row: DiagramRow, patch: Partial<Pick<DiagramRow, "status" | "verification">>, done: string) {
    const { error } = await backend()
      .from("diagrams")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    if (error) setError(friendlyError(error));
    else {
      setMessage(done);
      await reload();
    }
  }

  async function remove(row: DiagramRow) {
    const { error } = await backend().from("diagrams").delete().eq("id", row.id);
    if (error) setError(friendlyError(error));
    else {
      setMessage(`Removed ${row.title}.`);
      await reload();
    }
  }

  return (
    <section aria-labelledby="lib-h">
      <h2 id="lib-h">My library</h2>
      <p>
        Add a diagram, explore it to check every landmark, then mark it checked and publish it to the{" "}
        <a href="/reference/library">Open Tactile Library</a>. Only checked diagrams can be published.
      </p>
      <p>
        <label>
          Example <DocPicker value={source} onChange={setSource} />
        </label>{" "}
        <button type="button" onClick={() => void addPreset()}>
          Add to my library
        </button>
      </p>
      <form onSubmit={(e) => void addJob(e)}>
        <label>
          Or a photo job id <input value={jobId} onChange={(e) => setJobId(e.target.value)} required />
        </label>{" "}
        <button type="submit">Add photo result</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {rows.length === 0 ? (
        <p>Your library is empty.</p>
      ) : (
        <ul>
          {rows.map((r) => (
            <li key={r.id}>
              <strong>{r.title}</strong>: {r.status === "published" ? "published" : "draft"},{" "}
              {r.verification === "teacher_verified" ? "checked by you" : r.verification === "ai_verified" ? "checked by AI, not yet by you" : "not checked"}.{" "}
              <a href={`/reference/explore?diagram=${r.id}`}>Explore</a>{" "}
              {r.verification !== "teacher_verified" && (
                <button type="button" onClick={() => void update(r, { verification: "teacher_verified" }, `${r.title} is marked as checked.`)}>
                  I checked it
                </button>
              )}{" "}
              {r.verification === "teacher_verified" &&
                (r.status === "published" ? (
                  <button type="button" onClick={() => void update(r, { status: "draft" }, `${r.title} is no longer public.`)}>
                    Unpublish
                  </button>
                ) : (
                  <button type="button" onClick={() => void update(r, { status: "published" }, `${r.title} is now in the Open Tactile Library.`)}>
                    Publish
                  </button>
                ))}{" "}
              <button type="button" onClick={() => void remove(r)} aria-label={`Remove ${r.title}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- homework

const KINDS: { id: Task["kind"]; label: string }[] = [
  { id: "move_landmark", label: "Find one point (move there)" },
  { id: "mark_points", label: "Mark several points" },
  { id: "set_params", label: "Set the sliders to values" },
  { id: "connect", label: "Draw back: rebuild every connection" },
  { id: "free", label: "Free exploration (you review it)" },
];

function Homework({ setMessage }: { setMessage: (m: string) => void }) {
  const { rows: library } = useMyDiagrams();
  const [source, setSource] = useState(`preset:${PRESET_DOCS[0]!.doc.id}`);
  const [kind, setKind] = useState<Task["kind"]>("move_landmark");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [landmark, setLandmark] = useState("");
  const [marks, setMarks] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, number>>({});
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [error, setError] = useState("");

  const doc: TactileDoc | undefined = source.startsWith("lib:")
    ? library.find((r) => `lib:${r.id}` === source)?.doc
    : PRESET_DOCS.find((p) => `preset:${p.doc.id}` === source)?.doc;
  const hasNodes = Boolean(doc?.elements.some((e) => e.type === "node"));

  async function reload() {
    const { data } = await backend().from("assignments").select("id, code, title, open, doc, task, created_at").order("created_at", { ascending: false });
    setAssignments((data as AssignmentRow[] | null) ?? []);
  }
  useEffect(() => {
    // Load on mount; every state update happens after the network await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, []);

  function build(): { doc: TactileDoc; task: Task } | string {
    if (!doc) return "Choose a diagram.";
    const p = prompt.trim();
    switch (kind) {
      case "move_landmark": {
        const lm = doc.landmarks.find((l) => l.id === landmark);
        if (!lm) return "Choose the point students must find.";
        return { doc, task: { kind, prompt: p || `Find ${lm.say ?? lm.kind}.`, target: { at: lm.at } } };
      }
      case "mark_points": {
        const pts = doc.landmarks.filter((l) => marks.includes(l.id));
        if (pts.length === 0) return "Choose at least one point to mark.";
        return { doc, task: { kind, prompt: p || `Mark all ${pts.length} points.`, target: { points: pts.map((l) => l.at) } } };
      }
      case "set_params": {
        if (doc.params.length === 0) return "This diagram has no sliders.";
        const v = Object.fromEntries(doc.params.map((q) => [q.id, values[q.id] ?? q.value]));
        return { doc, task: { kind, prompt: p || "Set the sliders to the right values.", target: { values: v } } };
      }
      case "connect":
        if (!hasNodes) return "Draw back needs a circuit or a tree.";
        return drawBackTask(doc, p || undefined);
      case "free":
        return { doc, task: { kind, prompt: p || "Explore the diagram and describe what you find." } };
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const built = build();
    if (typeof built === "string") {
      setError(built);
      return;
    }
    const res = await fetch("/api/assignments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: title.trim() || doc!.meta.title, doc: built.doc, task: built.task }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { code?: string; error?: string } | null;
    if (!res?.ok || !body?.code) {
      setError(body?.error === "sign_in_required" ? "Your sign-in expired. Sign in again." : `Homework was not created: ${body?.error ?? "server unreachable"}.`);
      return;
    }
    setMessage(`Homework created. The code is ${body.code.split("").join(" ")}.`);
    setTitle("");
    setPrompt("");
    await reload();
  }

  async function toggle(a: AssignmentRow) {
    await backend().from("assignments").update({ open: !a.open }).eq("id", a.id);
    setMessage(`${a.title} is now ${a.open ? "closed" : "open"}.`);
    await reload();
  }

  return (
    <section aria-labelledby="hw-h">
      <h2 id="hw-h">Homework: Solve and Draw Back</h2>
      <form onSubmit={(e) => void create(e)}>
        <fieldset>
          <legend>New homework</legend>
          <p>
            <label>
              Diagram{" "}
              <DocPicker
                value={source}
                onChange={(v) => {
                  setSource(v);
                  setLandmark("");
                  setMarks([]);
                  setValues({});
                }}
                extra={library}
              />
            </label>
          </p>
          <p>
            <label>
              Task{" "}
              <select value={kind} onChange={(e) => setKind(e.target.value as Task["kind"])}>
                {KINDS.map((k) => (
                  <option key={k.id} value={k.id} disabled={k.id === "connect" && !hasNodes}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
          </p>
          {kind === "move_landmark" && doc && (
            <p>
              <label>
                Answer{" "}
                <select value={landmark} onChange={(e) => setLandmark(e.target.value)} required>
                  <option value="">Choose a point</option>
                  {doc.landmarks.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.say ?? l.kind} at {speakPoint(l.at)}
                    </option>
                  ))}
                </select>
              </label>
            </p>
          )}
          {kind === "mark_points" && doc && (
            <fieldset>
              <legend>Points students must mark</legend>
              {doc.landmarks.map((l) => (
                <p key={l.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={marks.includes(l.id)}
                      onChange={(e) => setMarks((m) => (e.target.checked ? [...m, l.id] : m.filter((x) => x !== l.id)))}
                    />{" "}
                    {l.say ?? l.kind} at {speakPoint(l.at)}
                  </label>
                </p>
              ))}
            </fieldset>
          )}
          {kind === "set_params" && doc && (
            <fieldset>
              <legend>Correct slider values</legend>
              {doc.params.length === 0 && <p>This diagram has no sliders. Choose the projectile, wave, tangent or parabola.</p>}
              {doc.params.map((q) => (
                <p key={q.id}>
                  <label>
                    {q.label} ({q.min} to {q.max}){" "}
                    <input type="number" min={q.min} max={q.max} step={q.step} value={values[q.id] ?? q.value} onChange={(e) => setValues((v) => ({ ...v, [q.id]: Number(e.target.value) }))} />
                  </label>
                </p>
              ))}
            </fieldset>
          )}
          {kind === "connect" && <p>Students get the junctions only and must rebuild every connection by keyboard.</p>}
          <p>
            <label>
              Title <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={doc?.meta.title} />
            </label>
          </p>
          <p>
            <label>
              Instructions for students <input value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={1000} size={50} placeholder="Written for you if empty" />
            </label>
          </p>
          <button type="submit">Create homework</button>
          {error && <p role="alert">{error}</p>}
        </fieldset>
      </form>

      <h3>My homework</h3>
      {assignments.length === 0 ? (
        <p>No homework yet.</p>
      ) : (
        <ul>
          {assignments.map((a) => (
            <li key={a.id}>
              <strong>{a.title}</strong>, code <span aria-label={a.code.split("").join(" ")}>{a.code}</span>, {a.open ? "open" : "closed"}.{" "}
              <a href={`/reference/homework?code=${a.code}`}>Student link</a>{" "}
              <button type="button" onClick={() => void toggle(a)}>
                {a.open ? "Close" : "Reopen"}
              </button>
              <Submissions assignment={a} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Submissions({ assignment }: { assignment: AssignmentRow }) {
  const [rows, setRows] = useState<SubmissionRow[] | null>(null);
  const [replayOf, setReplayOf] = useState<string | null>(null);

  async function load() {
    const { data } = await backend()
      .from("submissions")
      .select("id, student_name, score, feedback, actions, duration_ms, created_at")
      .eq("assignment_id", assignment.id)
      .order("created_at", { ascending: false });
    setRows((data as SubmissionRow[] | null) ?? []);
  }

  if (rows === null)
    return (
      <p>
        <button type="button" onClick={() => void load()}>
          Show submissions
        </button>
      </p>
    );
  return (
    <div>
      {rows.length === 0 ? (
        <p>No submissions yet.</p>
      ) : (
        <ul>
          {rows.map((s) => (
            <li key={s.id}>
              {s.student_name}: {s.feedback.graded ? `${s.score} out of 100` : "to review"}, {Math.round(s.duration_ms / 1000)} seconds.{" "}
              <button type="button" onClick={() => setReplayOf(replayOf === s.id ? null : s.id)} aria-expanded={replayOf === s.id}>
                Replay
              </button>
              {replayOf === s.id && <Replay doc={assignment.doc} task={assignment.task} submission={s} />}
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => void load()}>
        Refresh
      </button>
    </div>
  );
}

/** Step through or play back exactly what the student did, with the same sounds they heard. */
function Replay({ doc, task, submission }: { doc: TactileDoc; task: Task; submission: SubmissionRow }) {
  const steps = buildReplay(doc, task, submission.actions);
  const voice = useVoice();
  const { politeRef, assertiveRef } = voice;
  const [playing, setPlaying] = useState(false);
  const stopRef = useRef(false);

  async function play() {
    const audio = voice.audio();
    await audio.start();
    const explorer = new Explorer(doc, { announceLandmarks: false });
    audio.attach(explorer);
    setPlaying(true);
    stopRef.current = false;
    let prev = 0;
    for (const step of steps) {
      if (stopRef.current) break;
      // Real timing, but long pauses are shortened to one second.
      await new Promise((r) => setTimeout(r, Math.min(1000, Math.max(60, step.t - prev))));
      prev = step.t;
      explorer.command({ type: "moveTo", x: step.cursor[0], y: step.cursor[1] });
      if (/Marked|Connected|Removed/.test(step.text)) voice.speech().say({ text: step.text, priority: "polite" });
    }
    audio.detach();
    explorer.dispose();
    setPlaying(false);
    voice.speech().say({ text: `End of replay. ${submission.feedback.summary}`, priority: "polite" });
  }

  return (
    <div>
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
      <p>{submission.feedback.summary}</p>
      <ul>
        {submission.feedback.items.map((i, k) => (
          <li key={k}>{i.message}</li>
        ))}
      </ul>
      {playing ? (
        <button type="button" onClick={() => (stopRef.current = true)}>
          Stop replay
        </button>
      ) : (
        <button type="button" onClick={() => void play()}>
          Play replay by sound
        </button>
      )}
      <details>
        <summary>All {steps.length} steps</summary>
        <ol>
          {steps.map((s, i) => (
            <li key={i}>
              {(s.t / 1000).toFixed(1)} s: {s.text || "moved"}, at {speakPoint(s.cursor)}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------- live classroom (F10)

const SIGNAL_TEXT: Record<SignalKind, string> = { joined: "joined", found: "found it", help: "needs help", left: "left" };

/**
 * Teacher side of the Live Inclusive Classroom. Start a class, read the 6 digit code aloud,
 * move sliders (coalesced to at most 10 changes per second) and hear who found it or needs help.
 */
function LiveClass({ setMessage }: { setMessage: (m: string) => void }) {
  const { rows: library } = useMyDiagrams();
  const voice = useVoice();
  const { politeRef, assertiveRef } = voice;
  const [source, setSource] = useState(`preset:${(PRESET_DOCS.find((p) => p.doc.params.length > 0) ?? PRESET_DOCS[0]!).doc.id}`);
  const [room, setRoom] = useState<{ code: string; snapshot: ClassSnapshot } | null>(null);
  const [values, setValues] = useState<Record<string, number>>({});
  const [signals, setSignals] = useState<TeacherEvent[]>([]);
  const [status, setStatus] = useState<LiveStatus>("closed");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const channelRef = useRef<LiveChannel<TeacherEvent> | null>(null);
  const lastIdRef = useRef(0);
  const pendingRef = useRef<Record<string, number>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const picked: TactileDoc | undefined = source.startsWith("lib:")
    ? library.find((r) => `lib:${r.id}` === source)?.doc
    : PRESET_DOCS.find((p) => `preset:${p.doc.id}` === source)?.doc;

  useEffect(() => () => channelRef.current?.close(), []);

  function addSignals(list: TeacherEvent[]) {
    const fresh = list.filter((s) => s.id > lastIdRef.current);
    if (fresh.length === 0) return;
    lastIdRef.current = Math.max(...fresh.map((s) => s.id));
    setSignals((old) => [...fresh.reverse(), ...old].slice(0, 200));
    for (const s of fresh) {
      voice.audio().play(s.kind === "help" ? "teacher" : s.kind === "left" ? "leave" : s.kind === "found" ? "saved" : "join");
      voice.speech().say({ text: `${s.name} ${SIGNAL_TEXT[s.kind]}.`, priority: s.kind === "help" ? "assertive" : "polite" });
    }
  }

  async function send(change: Record<string, unknown>, code = room?.code) {
    if (!code) return null;
    const res = await fetch(`/api/classrooms/${code}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(change),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { snapshot?: ClassSnapshot; error?: string } | null;
    if (!res?.ok || !body?.snapshot) {
      setError(body?.error === "sign_in_required" ? "Your sign-in expired. Sign in again." : `The class did not get that change: ${body?.error ?? "server unreachable"}.`);
      return null;
    }
    setError("");
    return body.snapshot;
  }

  async function start() {
    if (!picked) return setError("Choose a diagram.");
    await voice.audio().start();
    const res = await fetch("/api/classrooms", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: picked.meta.title, doc: picked }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as (CreateResponse & { error?: string }) | null;
    if (!res?.ok || !body?.code) return setError(`The class did not start: ${body?.error ?? "server unreachable"}.`);
    setError("");
    setRoom({ code: body.code, snapshot: body.snapshot });
    setValues(Object.fromEntries(picked.params.map((p) => [p.id, p.value])));
    setSignals([]);
    lastIdRef.current = 0;
    setMessage(`Live class started. The code is ${body.code.split("").join(" ")}. Students open the Join class page.`);
    channelRef.current?.close();
    const code = body.code;
    const channel = new LiveChannel<TeacherEvent>({
      connection: body.events,
      onEvent: (e) => addSignals([e]),
      onStatus: setStatus,
      poll: async () => {
        const r = await fetch(`/api/classrooms/${code}/signals?after=${lastIdRef.current}`, { cache: "no-store" });
        if (r.ok) addSignals(((await r.json()) as { signals: TeacherEvent[] }).signals);
      },
    });
    channelRef.current = channel;
    channel.start();
  }

  /**
   * Slider moves are throttled to at most one request every 100 ms. The first move goes out at
   * once (no waiting), later moves inside the window are merged and sent when it ends.
   */
  function move(id: string, value: number) {
    setValues((v) => ({ ...v, [id]: value }));
    pendingRef.current[id] = value;
    if (timerRef.current) return;
    const flush = () => {
      const params = pendingRef.current;
      pendingRef.current = {};
      if (Object.keys(params).length === 0) {
        timerRef.current = null;
        return;
      }
      void send({ params });
      timerRef.current = setTimeout(flush, 100);
    };
    flush();
  }

  async function swap() {
    if (!picked || !room) return;
    const s = await send({ doc: picked, title: picked.meta.title });
    if (s) {
      setRoom({ code: room.code, snapshot: s });
      setValues(Object.fromEntries(picked.params.map((p) => [p.id, p.value])));
      setMessage(`The class now sees ${picked.meta.title}.`);
    }
  }

  async function speak(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    if (await send({ message: text.trim() })) {
      setMessage("Message sent. Every student hears it.");
      setText("");
    }
  }

  async function end() {
    if (!room) return;
    await send({ end: true });
    channelRef.current?.close();
    channelRef.current = null;
    setRoom(null);
    setStatus("closed");
    setMessage("The class has ended.");
  }

  const doc = room?.snapshot.doc;
  const roster = new Map<string, SignalKind>();
  for (const s of [...signals].reverse()) roster.set(s.name, s.kind);

  return (
    <section aria-labelledby="live-h">
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
      <h2 id="live-h">Live class</h2>
      <p>Show one diagram to the whole class. Every student hears it change the moment you move a slider.</p>
      <p>
        <label>
          Diagram <DocPicker value={source} onChange={setSource} extra={library} />
        </label>{" "}
        {!room ? (
          <button type="button" onClick={() => void start()}>
            Start live class
          </button>
        ) : (
          <button type="button" onClick={() => void swap()}>
            Show this diagram to the class
          </button>
        )}
      </p>
      <p role="alert">{error}</p>

      {room && doc && (
        <>
          <p style={{ fontSize: "1.6rem" }}>
            Class code: <strong aria-label={room.code.split("").join(" ")}>{room.code}</strong>
          </p>
          <p>
            Students open <a href={`/reference/join?code=${room.code}`}>/reference/join</a> and type the code.{" "}
            {status === "live" ? "Live connection ready." : status === "polling" ? "Live connection lost; checking every 2 seconds." : "Connecting."}
          </p>
          <DiagramCanvas doc={doc} params={values} />
          {doc.params.length > 0 && (
            <fieldset>
              <legend>Move these and every student hears the change</legend>
              {doc.params.map((p) => (
                <p key={p.id}>
                  <label>
                    {p.label}: {values[p.id] ?? p.value}{" "}
                    <input
                      type="range"
                      min={p.min}
                      max={p.max}
                      step={p.step}
                      value={values[p.id] ?? p.value}
                      onChange={(e) => move(p.id, Number(e.target.value))}
                    />
                  </label>
                </p>
              ))}
            </fieldset>
          )}
          <form onSubmit={(e) => void speak(e)}>
            <label>
              Say to the class <input maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
            </label>{" "}
            <button type="submit">Send</button>
          </form>
          <h3>Students ({roster.size})</h3>
          {roster.size === 0 ? (
            <p>No one has joined yet.</p>
          ) : (
            <ul>
              {[...roster].map(([n, k]) => (
                <li key={n}>
                  {n}: {SIGNAL_TEXT[k]}
                </li>
              ))}
            </ul>
          )}
          <p>
            <button type="button" onClick={() => void end()}>
              End class
            </button>
          </p>
        </>
      )}
    </section>
  );
}
