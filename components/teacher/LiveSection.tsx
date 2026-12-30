"use client";

import { MathText } from "@/components/ui/MathText";
import { printMath } from "@/components/lab/format";
import { useEffect, useRef, useState } from "react";
import type { TactileDoc } from "@unseen/tactile-schema";
import { Figure } from "@/components/lab/Figure";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { Confirm } from "@/components/ui/Confirm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import type {
  ClassSnapshot,
  CreateResponse,
  SignalKind,
  StudentFixEvent,
  TeacherChannelEvent,
  TeacherEvent,
} from "@/lib/classroomProtocol";
import { LiveChannel, type LiveStatus } from "@/lib/liveChannel";
import { call } from "./api";
import { DiagramPicker } from "./DiagramPicker";
import { DrillPanel } from "./DrillPanel";
import { isFixEvent } from "./drill";
import { PRESETS, docOf, type DiagramRow } from "./library";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

const SIGNAL: Record<SignalKind, string> = {
  joined: "Joined",
  found: "Found it",
  help: "Needs help",
  left: "Left",
};
const STATUS: Record<LiveStatus, string> = {
  connecting: "Connecting",
  live: "Connected",
  polling: "Following every 2 seconds",
  closed: "Not connected",
};
const spaced = (code: string) => code.split("").join(" ");
const firstWithValues =
  PRESETS.find((p) => p.doc.params.length > 0) ?? PRESETS[0]!;

/** One student's card in the class grid: the latest signal per name, in the order they joined. */
interface Card {
  name: string;
  kind: SignalKind;
  at: string;
  /** Changed since it was last read, for the 100 ms margin mark. */
  fresh: number;
}

/**
 * Live class (design plan, "Teacher / homework and live class"): choose a diagram, Start live class,
 * the code under the title. What the class sees is named apart from a draft: Show this diagram to the
 * class is explicit and is labelled Shared only on the server's answer. Values have typed entries and
 * follow at once (at most ten updates a second). Message and Send keep unsent text on failure.
 * Students are a still grid of named cards, the film's class grid on paper; a card never moves. End
 * class and Delete class are separate, confirmed actions.
 */
/** What the class sees, and since when. */
const sharedNow = (title: string) => ({ title, at: Date.now() });

export function LiveSection({ library, onOpenChange }: { library: DiagramRow[] | null; onOpenChange?: (open: boolean) => void }) {
  const { regions, say } = useSpeaker();
  const [source, setSource] = useState(`preset:${firstWithValues.doc.id}`);
  const [room, setRoom] = useState<{
    code: string;
    snapshot: ClassSnapshot;
  } | null>(null);
  const isOpen = room !== null;
  useEffect(() => onOpenChange?.(isOpen), [isOpen, onOpenChange]);
  const [shared, setShared] = useState<{ title: string; at: number } | null>(
    null,
  );
  const [values, setValues] = useState<Record<string, number>>({});
  const [cards, setCards] = useState<Card[]>([]);
  const [status, setStatus] = useState<LiveStatus>("closed");
  const [text, setText] = useState("");
  const [state, setState] = useState<RequestState>(IDLE);
  const [sent, setSent] = useState<RequestState>(IDLE);
  const [ask, setAsk] = useState<"end" | "delete" | null>(null);
  const [asking, setAsking] = useState<RequestState>(IDLE);
  const channel = useRef<LiveChannel<TeacherChannelEvent> | null>(null);
  const fixes = useRef<((e: StudentFixEvent) => void) | null>(null);
  const lastId = useRef(0);
  const pending = useRef<Record<string, number>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const picked: TactileDoc | undefined = docOf(source, library);
  const sharedDoc = room?.snapshot.doc;
  const draft =
    !!room &&
    !!picked &&
    (picked.id !== sharedDoc?.id ||
      picked.meta.title !== sharedDoc?.meta.title);

  useEffect(() => () => channel.current?.close(), []);

  function signals(list: TeacherEvent[]) {
    const fresh = list.filter((x) => x.id > lastId.current);
    if (!fresh.length) return;
    lastId.current = Math.max(...fresh.map((x) => x.id));
    setCards((old) => {
      const next = [...old];
      for (const x of fresh) {
        const i = next.findIndex((c) => c.name === x.name);
        const card = { name: x.name, kind: x.kind, at: x.at, fresh: x.id };
        if (i >= 0) next[i] = card;
        else next.push(card);
      }
      return next;
    });
    for (const x of fresh)
      say(
        `${x.name}: ${SIGNAL[x.kind].toLowerCase()}.`,
        x.kind === "help" ? "assertive" : "polite",
      );
  }

  async function send(change: Record<string, unknown>) {
    if (!room) return null;
    const r = await call<{ snapshot: ClassSnapshot }>(
      "PATCH",
      `/api/classrooms/${room.code}`,
      change,
    );
    return r.ok
      ? r.data.snapshot
      : (setState({
          kind: "error",
          message: `The class did not get that change. ${r.error}`,
        }),
        null);
  }

  async function start() {
    if (!picked) return;
    setState({ kind: "pending", label: "Starting the live class" });
    const r = await call<CreateResponse>("POST", "/api/classrooms", {
      title: picked.meta.title,
      doc: picked,
    });
    if (!r.ok)
      return setState({
        kind: "error",
        message: `The class did not start. ${r.error}`,
      });
    const { code, snapshot, events } = r.data;
    setRoom({ code, snapshot });
    setShared(sharedNow(picked.meta.title));
    setValues(Object.fromEntries(picked.params.map((p) => [p.id, p.value])));
    setCards([]);
    lastId.current = 0;
    setState({
      kind: "done",
      label: "Started",
      detail: `Students join with the code ${spaced(code)}.`,
    });
    say(`Live class started. The code is ${spaced(code)}.`);
    channel.current?.close();
    const ch = new LiveChannel<TeacherChannelEvent>({
      connection: events,
      // A student's drill fix goes to the drill panel, never to the signal cards.
      onEvent: (e) => (isFixEvent(e) ? fixes.current?.(e) : signals([e])),
      onStatus: setStatus,
      poll: async () => {
        const res = await fetch(
          `/api/classrooms/${code}/signals?after=${lastId.current}`,
          { cache: "no-store" },
        ).catch(() => null);
        if (res?.ok)
          signals(((await res.json()) as { signals: TeacherEvent[] }).signals);
      },
    });
    channel.current = ch;
    ch.start();
  }

  /** Values follow the slider with no easing; the first move goes at once, later ones merge per 100 ms. */
  function move(id: string, value: number) {
    setValues((v) => ({ ...v, [id]: value }));
    pending.current[id] = value;
    if (timer.current) return;
    const flush = () => {
      const params = pending.current;
      pending.current = {};
      if (!Object.keys(params).length) {
        timer.current = null;
        return;
      }
      void send({ params });
      timer.current = setTimeout(flush, 100);
    };
    flush();
  }

  async function show() {
    if (!picked || !room) return;
    setState({
      kind: "pending",
      label: `Showing ${printMath(picked.meta.title)}`,
    });
    const snap = await send({ doc: picked, title: picked.meta.title });
    if (!snap) return;
    setRoom({ code: room.code, snapshot: snap });
    setShared(sharedNow(picked.meta.title));
    setValues(Object.fromEntries(picked.params.map((p) => [p.id, p.value])));
    setState({
      kind: "done",
      label: "Shared",
      detail: `The class sees ${printMath(picked.meta.title)}.`,
    });
  }

  async function message(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setSent({ kind: "pending", label: "Sending" });
    if (await send({ message: text.trim() })) {
      setSent({
        kind: "done",
        label: "Sent",
        detail:
          "Sent to the class; each student hears it when their page has it.",
      });
      setText("");
    } else
      setSent({
        kind: "error",
        message: "Not sent. Your message is kept: send it again.",
      });
  }

  async function confirm() {
    if (!room || !ask) return;
    setAsking({
      kind: "pending",
      label: ask === "end" ? "Ending the class" : "Deleting the class",
    });
    const ok =
      ask === "end"
        ? !!(await send({ end: true }))
        : (await call("DELETE", `/api/classrooms/${room.code}`)).ok;
    if (!ok)
      return setAsking({
        kind: "error",
        message: "Nothing changed. Try again.",
      });
    channel.current?.close();
    channel.current = null;
    setAsk(null);
    setStatus("closed");
    setRoom(null);
    setShared(null);
    setState({
      kind: "done",
      label: ask === "end" ? "Class ended" : "Class deleted",
      detail:
        ask === "end"
          ? "Students were told the class is over."
          : "The class and its signals are deleted.",
    });
  }

  return (
    <div className={t.stack}>
      {regions}
      <h2 className={s.h2}>
        {room ? `Live class: ${printMath(room.snapshot.title)}` : "Live class"}
      </h2>
      {room && (
        <p className={t.liveCode}>
          Code{" "}
          <strong className={t.code} aria-label={spaced(room.code)}>
            {room.code}
          </strong>
          <span className={s.status} data-state={status}>
            {STATUS[status]}
          </span>
        </p>
      )}
      <div className={t.builder}>
        <div className={t.form}>
          <DiagramPicker
            id="live-diagram"
            value={source}
            onChange={setSource}
            library={library}
          />
          {shared && (
            <p className={t.shared}>
              Shared with the class:{" "}
              <strong>
                <MathText text={shared.title} />
              </strong>
              , since{" "}
              {new Date(shared.at).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          )}
          {draft && (
            <p className={s.muted}>
              Draft: <MathText text={picked!.meta.title} /> is not shown to the
              class until you press Show this diagram to the class.
            </p>
          )}
          <p className={s.row}>
            {!room ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void start()}
                disabled={state.kind === "pending"}
              >
                Start live class
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void show()}
                disabled={!draft}
              >
                Show this diagram to the class
              </button>
            )}
          </p>
          <RequestStatus state={state} />
        </div>
        {(sharedDoc ?? picked) && (
          <figure className={t.preview}>
            <figcaption className={s.muted}>
              {room
                ? draft
                  ? `Draft preview: ${printMath(picked!.meta.title)}`
                  : `What the class sees: ${printMath(sharedDoc!.meta.title)}`
                : `Preview: ${printMath(picked!.meta.title)}`}
            </figcaption>
            <Figure
              doc={draft || !sharedDoc ? picked! : sharedDoc}
              params={draft ? undefined : values}
            />
          </figure>
        )}
      </div>

      {room && sharedDoc && sharedDoc.params.length > 0 && (
        <fieldset className={t.fieldset}>
          <legend>Values the class hears change</legend>
          {sharedDoc.params.map((p) => (
            <div key={p.id} className={t.value}>
              <label htmlFor={`live-${p.id}`}>{p.label}</label>
              <input
                id={`live-${p.id}`}
                type="range"
                min={p.min}
                max={p.max}
                step={p.step}
                value={values[p.id] ?? p.value}
                onChange={(e) => move(p.id, Number(e.target.value))}
              />
              <input
                className="mono"
                type="number"
                aria-label={`${p.label}, typed value`}
                min={p.min}
                max={p.max}
                step={p.step}
                value={values[p.id] ?? p.value}
                onChange={(e) =>
                  e.target.value !== "" && move(p.id, Number(e.target.value))
                }
              />
            </div>
          ))}
        </fieldset>
      )}

      {room && (
        <form
          className={t.form}
          onSubmit={(e) => void message(e)}
          aria-label="Message to the class"
        >
          <label className={s.field}>
            Message
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder="Find the lowest point"
            />
          </label>
          <p className={s.row}>
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={sent.kind === "pending"}
            >
              Send
            </button>
          </p>
          <RequestStatus state={sent} />
        </form>
      )}

      {room && (
        <section aria-labelledby="grid-h">
          <h3 id="grid-h" className={s.h3}>
            Students ({cards.filter((c) => c.kind !== "left").length})
          </h3>
          {cards.length === 0 ? (
            <p className={s.muted}>
              No one has joined yet. Read out the code: {spaced(room.code)}.
            </p>
          ) : (
            <ul className={t.grid}>
              {cards.map((c) => (
                <li key={c.name} data-kind={c.kind} data-fresh={c.fresh}>
                  <strong>{c.name}</strong>
                  <span>{SIGNAL[c.kind]}</span>
                  <time dateTime={c.at}>
                    {new Date(c.at).toLocaleTimeString(undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {room && <DrillPanel code={room.code} say={say} fixesRef={fixes} />}

      {room && (
        <section className={t.apart} aria-labelledby="live-manage-h">
          <h3 id="live-manage-h" className={s.h3}>
            End or delete
          </h3>
          <p className={s.row}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => (setAsking(IDLE), setAsk("end"))}
            >
              End class
            </button>
            <button
              type="button"
              className="btn-link"
              onClick={() => (setAsking(IDLE), setAsk("delete"))}
            >
              Delete class
            </button>
          </p>
        </section>
      )}
      <Confirm
        open={!!ask}
        title={
          ask === "end"
            ? `End ${room?.snapshot.title}?`
            : `Delete ${room?.snapshot.title}?`
        }
        keepLabel="Keep teaching"
        confirmLabel={
          ask === "end" ? "Yes, end the class" : "Yes, delete the class"
        }
        state={asking}
        onKeep={() => setAsk(null)}
        onConfirm={() => void confirm()}
      >
        <p>
          {ask === "end"
            ? "Every student is told the class is over. The code stops working."
            : "The class ends if it is running, then the class and every student signal are deleted for good."}
        </p>
      </Confirm>
    </div>
  );
}
