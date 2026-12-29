"use client";

import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { MathText } from "@/components/ui/MathText";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { DiagramLab } from "@/components/lab/DiagramLab";
import { sourceFor } from "@/components/lab/source";
import { useSpeaker } from "@/components/learn/useSpeaker";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import {
  isClassCode,
  type ClassEvent,
  type ClassSnapshot,
  type JoinResponse,
} from "@/lib/classroomProtocol";
import { LiveChannel, type LiveStatus } from "@/lib/liveChannel";
import { failureWords } from "@/components/ui/failures";
import { describePoint } from "@/core/v2/classroom/pointer";
import { fixSent, studentDrillStart } from "@/core/v2/cloud/drill";
import { stepFromSnapshot, stepStudentDrill } from "./drill";
import { StudentDrill } from "./StudentDrill";
import s from "@/components/page/paper.module.css";

/** The connection in words, so nobody has to read a colour. */
const STATUS_TEXT: Record<LiveStatus, string> = {
  connecting: "Connecting",
  live: "Connected",
  polling: "Following every 2 seconds",
  closed: "Unable to connect",
};

interface Message {
  at: number;
  text: string;
}

/** A diagram with nothing to explore yet: the teacher has not shown one. */
const isEmpty = (doc: TactileDoc) =>
  !doc.elements.some((e) => e.type !== "label");

/**
 * Live class (design plan, "14 Live class"; F10). Code and name, then Join class. Once in, the class
 * name is the title and the teacher's diagram opens in the Lab; the Lab shows the teacher's values
 * read-only, marks a changed one and says "Teacher changed a to 2" once it settles. Teacher messages
 * are listed oldest first and never take focus. I found it and I need help stay in reach at the
 * bottom of the screen and report delivered or failed to this student only. A lost connection marks
 * the view as possibly out of date; on reconnect the current diagram is fetched first. Leave class
 * ends the session; Class ended offers Join another class.
 */
export function JoinClient({ initialCode = "" }: { initialCode?: string }) {
  const { regions, say } = useSpeaker();
  const [code, setCode] = useState(isClassCode(initialCode) ? initialCode : "");
  const [name, setName] = useState("");
  const [state, setState] = useState<RequestState>(IDLE);
  const [joined, setJoined] = useState<{ code: string; name: string } | null>(
    null,
  );
  const [title, setTitle] = useState("");
  const [doc, setDoc] = useState<TactileDoc | null>(null);
  /** The diagram for the laser pointer's words; events can arrive in a listener made before it. */
  const pointerDoc = useRef<TactileDoc | null>(null);
  const pointerSeq = useRef(0);
  const [values, setValues] = useState<Record<string, number>>({});
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [stale, setStale] = useState(false);
  const [ended, setEnded] = useState(false);
  const [sent, setSent] = useState<RequestState>(IDLE);
  const channel = useRef<LiveChannel<ClassEvent> | null>(null);
  const version = useRef(-1);
  const docKey = useRef("");
  const lastMessage = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Outage drill: a ref for the live channel's callbacks, state for the screen.
  const [drill, setDrill] = useState(studentDrillStart);
  const drillNow = useRef(studentDrillStart);
  const me = useRef("");

  useEffect(() => () => channel.current?.close(), []);

  function addMessage(text: string, announce: boolean) {
    if (text === lastMessage.current) return;
    lastMessage.current = text;
    setMessages((list) => [...list, { at: Date.now(), text }].slice(-5));
    if (announce) say(`Teacher says: ${text}`, "assertive");
  }

  function finish() {
    channel.current?.close();
    channel.current = null;
    setEnded(true);
    say("The teacher ended the class. Thank you for joining.", "assertive");
  }

  /** Says the teacher's point once: a point already heard, or one from before joining, is not said again. */
  function hearPoint(at: [number, number], seq: number, announce: boolean) {
    if (seq <= pointerSeq.current) return;
    pointerSeq.current = seq;
    if (announce && pointerDoc.current) say(describePoint(at, pointerDoc.current.space, null), "assertive");
  }

  function hearDrill(step: ReturnType<typeof stepStudentDrill>, announce: boolean) {
    if (step.state === drillNow.current) return;
    drillNow.current = step.state;
    setDrill(step.state);
    if (announce) for (const line of step.lines) say(line, "assertive");
  }

  /** A snapshot from joining or a poll. Only a newer version changes anything, except the pointer and the drill. */
  function apply(snap: ClassSnapshot, announce: boolean) {
    if (snap.pointer) hearPoint(snap.pointer.at, snap.pointer.seq, announce);
    // A drill is always said, even one already running when the student joins.
    hearDrill(stepFromSnapshot(drillNow.current, snap, Date.now(), me.current), true);
    if (snap.version <= version.current) return;
    version.current = snap.version;
    if (!snap.open) return finish();
    setTitle(snap.title);
    const parsed = parseTactileDoc(snap.doc);
    if (parsed.ok) {
      const key = `${parsed.doc.id}:${parsed.doc.meta.title}`;
      if (key !== docKey.current) {
        docKey.current = key;
        setDoc(parsed.doc);
        pointerDoc.current = parsed.doc;
        if (announce && !isEmpty(parsed.doc))
          say(
            `The teacher changed the diagram to ${parsed.doc.meta.title}. ${parsed.doc.narration?.summary ?? ""}`,
            "assertive",
          );
      }
      setValues({ ...snap.params });
    }
    if (snap.message) addMessage(snap.message, announce);
  }

  async function poll(c: string) {
    const res = await fetch(`/api/classrooms/${c}`, {
      cache: "no-store",
    }).catch(() => null);
    if (res?.status === 404) return finish();
    const body = res?.ok
      ? ((await res.json().catch(() => null)) as {
          snapshot?: ClassSnapshot;
        } | null)
      : null;
    // A failed poll keeps the last view, marked as possibly out of date until a poll succeeds.
    setStale(!body?.snapshot);
    if (body?.snapshot) apply(body.snapshot, true);
  }

  function onEvent(e: ClassEvent, c: string) {
    // Unseen 2.0 laser pointer (1.10): said at once, and it does not move the version on.
    if (e.type === "point") return hearPoint(e.at, e.seq, true);
    // The outage drill keeps the version too.
    if (e.type === "trigger_outage" || e.type === "outage_resolved")
      return hearDrill(stepStudentDrill(drillNow.current, [e], Date.now(), me.current), true);
    if (e.version <= version.current) return;
    if (e.type === "params") {
      version.current = e.version;
      setValues((v) => ({ ...v, ...e.values }));
    } else if (e.type === "message") {
      version.current = e.version;
      addMessage(e.text, true);
    } else if (e.type === "doc")
      void poll(c); // the new diagram is too big to push
    else if (e.type === "end") finish();
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    const c = code.replace(/\D/g, "");
    if (!isClassCode(c))
      return setState({
        kind: "error",
        message: "The class code has 6 digits.",
        fix: { href: "#live-code", label: "Check the code" },
      });
    setState({ kind: "pending", label: "Joining the class" });
    const res = await fetch(`/api/classrooms/${c}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    }).catch(() => null);
    if (res?.status === 404)
      return setState({
        kind: "error",
        message: "No open class has that code. Check it with your teacher.",
        fix: { href: "#live-code", label: "Check the code" },
      });
    const body = (await res?.json().catch(() => null)) as
      (JoinResponse & { error?: string }) | null;
    if (!res?.ok || !body?.snapshot)
      return setState({
        kind: "error",
        message: failureWords(body?.error, {
          retryAfter: res?.headers.get("retry-after"),
          fallback: "Unable to connect. Check the connection and join again.",
        }),
      });
    version.current = -1;
    drillNow.current = studentDrillStart;
    setDrill(studentDrillStart);
    docKey.current = "";
    lastMessage.current = null;
    setMessages([]);
    setEnded(false);
    setStale(false);
    setSent(IDLE);
    setStatus(body.events ? "connecting" : "polling");
    setJoined({ code: c, name: name.trim() });
    me.current = name.trim();
    apply(body.snapshot, false);
    setState(IDLE);
    say(
      `You joined ${body.snapshot.title}. ${isEmpty(body.snapshot.doc) ? "Waiting for the teacher to show a diagram." : (body.snapshot.doc.narration?.summary ?? "")}`,
      "assertive",
    );
    let was: LiveStatus = body.events ? "connecting" : "polling";
    const ch = new LiveChannel<ClassEvent>({
      connection: body.events,
      onEvent: (ev) => onEvent(ev, c),
      onStatus: (st) => {
        setStatus(st);
        // Honest words: "dropped" only when a live connection was there to drop.
        if (st === "polling")
          say(
            was === "live"
              ? "The live connection dropped. Following the class every 2 seconds."
              : "Following the class every 2 seconds.",
          );
        // Back after a drop: fetch the current diagram before relying on pushed changes again.
        if (st === "live" && was === "polling") void poll(c);
        if (st === "live") say("Connected.");
        was = st;
      },
      poll: () => poll(c),
    });
    channel.current = ch;
    ch.start();
    focusSoon(() => heading.current);
  }

  async function signal(kind: "found" | "help") {
    if (!joined) return;
    const label = kind === "found" ? "I found it" : "I need help";
    setSent({ kind: "pending", label: `Sending ${label}` });
    const res = await fetch(`/api/classrooms/${joined.code}/signals`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: joined.name, kind }),
    }).catch(() => null);
    if (res?.ok) {
      setSent({
        kind: "done",
        label: "Delivered",
        detail:
          kind === "found"
            ? "Your teacher knows you found it."
            : "Your teacher knows you need help.",
      });
      say(`Delivered: ${label}.`);
    } else {
      setSent({
        kind: "error",
        message: `${label} did not reach your teacher. Press it again.`,
      });
      say(`${label} did not reach your teacher. Press it again.`, "assertive");
    }
  }

  function leave() {
    if (joined && !ended) {
      void fetch(`/api/classrooms/${joined.code}/signals`, {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: joined.name, kind: "left" }),
      }).catch(() => null);
    }
    channel.current?.close();
    channel.current = null;
    setJoined(null);
    setDoc(null);
    setEnded(false);
    say("You left the class.");
    focusSoon(() => document.getElementById("live-code"));
  }

  if (!joined) {
    return (
      <main id="main" className={s.main}>
        {regions}
        <h1 className={s.title}>{PAGES.join.title}</h1>
        <p className={s.lede}>
          Type the 6 digit code from your teacher and your first name. You
          follow the same diagram as the class, at your own pace.
        </p>
        <form
          className={s.form}
          onSubmit={(e) => void join(e)}
          aria-label="Join a live class"
        >
          <label className={s.field}>
            Class code
            <input
              id="live-code"
              inputMode="numeric"
              autoComplete="off"
              maxLength={9}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </label>
          <label className={s.field}>
            Your name
            <input
              autoComplete="given-name"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <p className={s.row}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={state.kind === "pending"}
            >
              {state.kind === "pending" ? "Joining the class" : "Join class"}
            </button>
          </p>
          <RequestStatus state={state} />
        </form>
        <p className={s.muted} style={{ marginTop: 32 }}>
          Joining a class you return to every week? Use{" "}
          <Link href="/learn/class">My study class</Link>.
        </p>
      </main>
    );
  }

  const waiting = !doc || isEmpty(doc);
  return (
    <main id="main" className={s.main}>
      {regions}
      <p className={s.eyebrow}>Live class</p>
      <h1 ref={heading} className={s.title} tabIndex={-1}>
        {ended ? "Class ended." : <MathText text={title} />}
      </h1>
      <p className={s.rowMeta} style={{ marginTop: 12 }}>
        <span className={s.status} data-state={ended ? "closed" : status}>
          {ended ? "The teacher ended the class" : STATUS_TEXT[status]}
        </span>
        <span>
          Joined as {joined.name}, class {joined.code.split("").join(" ")}
        </span>
      </p>
      {!ended && stale && (
        <RequestStatus
          state={{
            kind: "stale",
            note: "The class cannot be reached right now. This view is the last one received; it updates when the connection is back.",
          }}
        />
      )}

      {ended ? (
        <p className={s.row} style={{ marginTop: 24 }}>
          <button type="button" className="btn btn-primary" onClick={leave}>
            Join another class
          </button>
          <Link href="/learn">Back to Lessons</Link>
        </p>
      ) : (
        <>
          {waiting ? (
            <p className={s.lede} style={{ marginTop: 24 }}>
              Waiting for the teacher to show a diagram.
            </p>
          ) : (
            <section className={s.section} aria-label="The teacher's diagram">
              <DiagramLab
                key={`${doc.id}:${doc.meta.title}`}
                doc={doc}
                source={sourceFor(doc)}
                embed={null}
                params={values}
                lockedBy="teacher"
                actions={
                  messages.length > 0 && (
                    <section aria-labelledby="msg-h">
                      <h2 id="msg-h" className={s.h3}>
                        From your teacher
                      </h2>
                      <ol className={s.messages}>
                        {messages.map((m) => (
                          <li key={m.at}>
                            <time dateTime={new Date(m.at).toISOString()}>
                              {new Date(m.at).toLocaleTimeString(undefined, {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </time>
                            {m.text}
                          </li>
                        ))}
                      </ol>
                    </section>
                  )
                }
              />
            </section>
          )}

          <StudentDrill
            code={joined.code}
            name={joined.name}
            state={drill}
            say={say}
            onSent={(id) => {
              drillNow.current = fixSent(drillNow.current, id);
              setDrill(drillNow.current);
            }}
          />

          <section className={s.danger} aria-label="Leave">
            <p className={s.row}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={leave}
              >
                Leave class
              </button>
            </p>
          </section>

          {/* The two signals stay in reach at the bottom of the screen, above a phone's safe area. */}
          <div
            className={s.dockBottom}
            role="group"
            aria-label="Tell your teacher"
          >
            <div className={s.signals}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void signal("found")}
                disabled={sent.kind === "pending"}
              >
                I found it
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void signal("help")}
                disabled={sent.kind === "pending"}
              >
                I need help
              </button>
            </div>
            <RequestStatus state={sent} />
          </div>
        </>
      )}
    </main>
  );
}
