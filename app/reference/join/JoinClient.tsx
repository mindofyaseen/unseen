"use client";

import { useEffect, useRef, useState } from "react";
import type { TactileDoc } from "@unseen/tactile-schema";
import { AudioRenderer, Explorer, Haptics, KEY_BINDINGS, SpeechBridge, keyToAction, sonifyFor, speakPoint } from "@unseen/engine";
import { isClassCode, type ClassEvent, type ClassSnapshot, type JoinResponse } from "@/lib/classroomProtocol";
import { LiveChannel, type LiveStatus } from "@/lib/liveChannel";
import DiagramCanvas from "../../_preview/DiagramCanvas";
import { loadSoundProfile, useSoundProfile } from "../../_preview/soundProfile";

/**
 * Student side of the Live Inclusive Classroom (F10). Join with the 6 digit code, explore the
 * teacher's diagram by sound and hear every change the teacher makes at once. AppSync Events
 * pushes changes; if the socket drops the page follows the class by polling every 2 seconds.
 */

const STATUS_TEXT: Record<LiveStatus, string> = {
  connecting: "Connecting to the class.",
  live: "Live. You hear changes as the teacher makes them.",
  polling: "Live connection lost. Still following the class every 2 seconds.",
  closed: "Not connected.",
};

export default function JoinClient() {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [joined, setJoined] = useState<{ code: string; name: string } | null>(null);
  const [snapshot, setSnapshot] = useState<ClassSnapshot | null>(null);
  const [params, setParams] = useState<Record<string, number>>({});
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [status, setStatus] = useState<LiveStatus>("closed");
  const [ended, setEnded] = useState(false);
  const [busy, setBusy] = useState(false);

  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const [soundProfile] = useSoundProfile();
  // A changed sound profile (for example "lower the pitch" by voice) applies at once.
  useEffect(() => explorerRef.current?.setSonify(sonifyFor(soundProfile)), [soundProfile]);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);
  const channelRef = useRef<LiveChannel<ClassEvent> | null>(null);
  const versionRef = useRef(-1);
  const docKeyRef = useRef("");
  const messageRef = useRef<string | null>(null);

  // Prefill ?code= from a shared link.
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code");
    if (c && isClassCode(c)) void Promise.resolve().then(() => setCode(c));
  }, []);

  useEffect(
    () => () => {
      channelRef.current?.close();
      explorerRef.current?.dispose();
      void audioRef.current?.close();
    },
    [],
  );

  const say = (text: string, priority: "polite" | "assertive" = "polite") => speechRef.current?.say({ text, priority });

  /** (Re)build the explorer for a document and apply the class parameters. */
  function load(doc: TactileDoc, values: Record<string, number>) {
    const audio = audioRef.current!;
    const speech = speechRef.current!;
    const haptics = hapticsRef.current!;
    explorerRef.current?.dispose();
    audio.detach();
    speech.detach();
    haptics.detach();
    const explorer = new Explorer(doc, { sonify: sonifyFor(loadSoundProfile()) });
    explorerRef.current = explorer;
    audio.attach(explorer);
    speech.attach(explorer);
    haptics.attach(explorer);
    explorer.on("cursor", ({ at }) => setCursor([at[0], at[1]]));
    explorer.on("params", ({ values: v }) => setParams({ ...v }));
    for (const [id, value] of Object.entries(values)) explorer.command({ type: "setParam", id, value });
    setParams({ ...explorer.params });
    docKeyRef.current = `${doc.id}:${doc.meta.title}`;
  }

  /** Apply a snapshot from join or a poll. Only newer versions change anything. */
  function applySnapshot(s: ClassSnapshot, announce: boolean) {
    if (s.version <= versionRef.current) return;
    versionRef.current = s.version;
    setSnapshot(s);
    if (!s.open) return finish();
    const key = `${s.doc.id}:${s.doc.meta.title}`;
    if (key !== docKeyRef.current) {
      load(s.doc, s.params);
      if (announce) {
        audioRef.current?.play("param");
        say(`The teacher changed the diagram to ${s.doc.meta.title}. ${s.doc.narration?.summary ?? ""}`, "assertive");
      }
    } else {
      for (const [id, value] of Object.entries(s.params)) explorerRef.current?.command({ type: "setParam", id, value });
      if (announce) audioRef.current?.play("param");
    }
    if (s.message && s.message !== messageRef.current) {
      messageRef.current = s.message;
      if (announce) {
        audioRef.current?.play("teacher");
        say(`Teacher says: ${s.message}`, "assertive");
      }
    }
  }

  async function poll(c: string) {
    const res = await fetch(`/api/classrooms/${c}`, { cache: "no-store" });
    if (res.status === 404) return finish();
    if (!res.ok) return;
    const body = (await res.json()) as { snapshot: ClassSnapshot };
    applySnapshot(body.snapshot, true);
  }

  function onEvent(e: ClassEvent, c: string) {
    if (e.version <= versionRef.current) return;
    switch (e.type) {
      case "params":
        versionRef.current = e.version;
        for (const [id, value] of Object.entries(e.values)) explorerRef.current?.command({ type: "setParam", id, value });
        audioRef.current?.play("param");
        break;
      case "message":
        versionRef.current = e.version;
        messageRef.current = e.text;
        audioRef.current?.play("teacher");
        say(`Teacher says: ${e.text}`, "assertive");
        break;
      case "doc":
        void poll(c); // fetch the new document (too big to push)
        break;
      case "end":
        finish();
        break;
    }
  }

  function finish() {
    channelRef.current?.close();
    channelRef.current = null;
    setEnded(true);
    audioRef.current?.play("leave");
    say("The teacher ended the class. Thank you for joining.", "assertive");
  }

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const c = code.replace(/\D/g, "");
    if (!isClassCode(c)) return setError("The class code has 6 digits.");
    if (!name.trim()) return setError("Type your name so the teacher knows who joined.");
    setBusy(true);
    try {
      // Audio must start from this click (browser autoplay rules).
      const audio = (audioRef.current ??= new AudioRenderer());
      await audio.start();
      speechRef.current ??= new SpeechBridge({ mode: "voice", politeRegion: politeRef.current, assertiveRegion: assertiveRef.current });
      hapticsRef.current ??= new Haptics();

      const res = await fetch(`/api/classrooms/${c}/join`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      }).catch(() => null);
      if (!res || res.status === 404) return setError("No open class has that code. Check the code with your teacher.");
      if (!res.ok) return setError("Could not join right now. Try again in a moment.");
      const body = (await res.json()) as JoinResponse;

      setJoined({ code: c, name: name.trim() });
      setEnded(false);
      versionRef.current = -1;
      docKeyRef.current = "";
      messageRef.current = null;
      applySnapshot(body.snapshot, false);
      audio.play("join");
      say(`You joined ${body.snapshot.title}. ${body.snapshot.doc.narration?.summary ?? ""} Focus the sound area and use the arrow keys.`, "assertive");
      if (body.snapshot.message) say(`Teacher says: ${body.snapshot.message}`);

      const channel = new LiveChannel<ClassEvent>({
        connection: body.events,
        onEvent: (ev) => onEvent(ev, c),
        onStatus: (s) => {
          setStatus(s);
          if (s === "polling") say(STATUS_TEXT.polling);
          if (s === "live") say("Live connection ready.");
        },
        poll: () => poll(c),
      });
      channelRef.current = channel;
      channel.start();
      requestAnimationFrame(() => stageRef.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  async function signal(kind: "found" | "help") {
    if (!joined) return;
    const res = await fetch(`/api/classrooms/${joined.code}/signals`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: joined.name, kind }),
    }).catch(() => null);
    if (res?.ok) {
      audioRef.current?.play("saved");
      say(kind === "found" ? "Sent: I found it." : "Sent: I need help. Your teacher has been told.");
    } else say("That did not reach the teacher. Try again.");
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
    channelRef.current?.close();
    channelRef.current = null;
    explorerRef.current?.dispose();
    explorerRef.current = null;
    setJoined(null);
    setSnapshot(null);
    setStatus("closed");
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const explorer = explorerRef.current;
    if (!explorer) return;
    const action = keyToAction(e, explorer.currentMode);
    if (!action) return;
    e.preventDefault();
    if (action.kind === "command") explorer.command(action.command);
    else if (action.kind === "repeat") speechRef.current?.repeat();
    else if (action.kind === "help") say(KEY_BINDINGS.map((b) => `${b.keys}: ${b.action}`).join(". "), "assertive");
    else if (action.kind === "lock") explorer.command({ type: "whereAmI" });
  }

  const doc = snapshot?.doc;
  return (
    <main id="main">
      <div ref={politeRef} aria-live="polite" className="sr-only" />
      <div ref={assertiveRef} aria-live="assertive" className="sr-only" />
      <h1>Join a live class</h1>

      {!joined ? (
        <form onSubmit={(e) => void join(e)}>
          <p>
            <label>
              Class code (6 digits){" "}
              <input inputMode="numeric" autoComplete="off" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
          </p>
          <p>
            <label>
              Your name <input autoComplete="given-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          </p>
          <button type="submit" disabled={busy}>
            {busy ? "Joining" : "Join class"}
          </button>
          <p role="alert">{error}</p>
        </form>
      ) : (
        <>
          <p role="status">
            {ended ? "The class has ended." : STATUS_TEXT[status]} Class {joined.code.split("").join(" ")}, joined as {joined.name}.
          </p>
          {doc && (
            <>
              <h2>{snapshot!.title}</h2>
              {snapshot!.message && <p>Teacher says: {snapshot!.message}</p>}
              <DiagramCanvas doc={doc} params={params} cursor={cursor} />
              <div
                ref={stageRef}
                tabIndex={0}
                role="application"
                aria-roledescription="sound diagram"
                aria-label={`${doc.meta.title}. Use arrow keys to explore, L for landmarks, W for where am I, H for help.`}
                onKeyDown={onKeyDown}
                style={{ border: "2px dashed #8ab4ff", borderRadius: 8, padding: "1.5rem 1rem", margin: "1rem 0" }}
              >
                <p aria-hidden="true">Focus here and use the keyboard. {cursor ? `At ${speakPoint(cursor)}.` : ""}</p>
              </div>
              {doc.params.length > 0 && (
                <p>
                  {doc.params.map((p) => `${p.label}: ${params[p.id] ?? p.value}`).join(". ")}. The teacher controls these.
                </p>
              )}
            </>
          )}
          {!ended && (
            <p>
              <button type="button" onClick={() => void signal("found")}>
                I found it
              </button>{" "}
              <button type="button" onClick={() => void signal("help")}>
                I need help
              </button>
            </p>
          )}
          <button type="button" onClick={leave}>
            {ended ? "Join another class" : "Leave class"}
          </button>
        </>
      )}
    </main>
  );
}
