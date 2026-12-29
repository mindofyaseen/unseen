"use client";

import { focusSoon } from "@/components/ui/focus";
import { MathText } from "@/components/ui/MathText";
import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  soundForScore,
  speakNumber,
  verifyTactileDoc,
  type Command,
  type GradeResult,
  type HomeworkAction,
  type HomeworkAnswer,
  type VoiceAction,
} from "@unseen/engine";
import type { EmbedSource, TactileDoc, Task } from "@unseen/tactile-schema";
import {
  saveFeel,
  saveSoundProfile,
  useFeel,
  useSoundProfile,
} from "@/components/settings/sound";
import {
  saveVoiceSettings,
  useVoiceSettings,
} from "@/components/settings/voice";
import { askedTour } from "@/components/offline/openable";
import { useVoiceActions } from "@/components/speak/actions";
import { Icon } from "@/components/ui/Icon";
import { RequestStatus } from "@/components/ui/Request";
import {
  compareKeyPoints,
  curvePath,
  curvesOf,
  engineAt,
  keyPointAt,
  keyPointName,
  modesOf,
  namesKeyPoints,
  nodeAt,
  partsOf,
  placePoint,
  restingPoint,
  type KeyPoint,
  type KeyPointChange,
} from "@/scenes/lab/plot";
import { stopAllAudio } from "./audioBus";
import { AskPanel } from "./AskPanel";
import { BrailleLine } from "./BrailleLine";
import { EmbedCopy } from "./EmbedCopy";
import { num, spokenTitle } from "./format";
import { LabEngine } from "./engine";
import { KeyField } from "./KeyField";
import { LabPlot } from "./LabPlot";
import { MovePad } from "./MovePad";
import { SoundFeel, SoundGuide } from "./SoundPanels";
import type { DocSource } from "./source";
import {
  ALL_TOOLS,
  TASK_HELP,
  answerGap,
  answerParts,
  type ToolId,
} from "./task";
import { TouchCopy } from "./TouchCopy";
import { TourPanel } from "./TourPanel";
import { Tool } from "./Tool";
import { TouchSurface } from "./TouchSurface";
import { useInputs } from "./useInputs";
import s from "./lab.module.css";

type P2 = [number, number];

interface Props {
  doc: TactileDoc;
  /** Where the server can load this diagram from (tours, the tutor), or null. */
  source: DocSource | null;
  /** How this diagram may be shared as an embed, or null when it may not. */
  embed: EmbedSource | null;
  /** Where the point rests before Start exploring (it may have travelled in from another page). */
  startAt?: P2 | null;
  /** Answering (task contexts): the task, and what to do with a submitted answer. */
  task?: Task;
  /** Where this task sits, shown above its instruction: "Practice task 1 of 2", "Task 2 of 5". */
  taskLabel?: string;
  /**
   * Sends a submitted answer. Returns the confirmed outcome; a refusal that names the fix (no name
   * yet, homework closed); or null when it could not be sent. The work stays unless it was confirmed.
   */
  onSubmit?: (submission: Submission) => Promise<SubmitResult>;
  /** What Submit says (a test hands in each task with "Save this answer"). */
  submitLabel?: string;
  /** The page's own action row, placed right after the core controls. */
  actions?: ReactNode;
  /** Told where the point was left when exploring stops, so a page can keep it (Back restores it). */
  onPoint?: (at: P2) => void;
  /** Values set from outside (a teacher in a live class). */
  params?: Readonly<Record<string, number>>;
  /** Who owns those values ("teacher"): they are read-only here, marked when they change and said once settled. */
  lockedBy?: string;
  /** The learner's own values to begin with, and where to report them, so a page can give them back later. */
  initialValues?: Readonly<Record<string, number>>;
  onValues?: (values: Readonly<Record<string, number>>) => void;
  /** Which supporting tools this page offers; a test leaves out the tour and the tutor. */
  tools?: readonly ToolId[];
  /** In practice: the task and the hint rung reached, so the tutor guides without giving the answer away. */
  practice?: { id: string; rung: number };
  /** While the page plays the whole curve: where its sound is now. The point goes with it, then back. */
  sweepAt?: P2 | null;
  /** Something the page knows that the checks do not (a photo review's open mismatches), said again before printing. */
  caution?: string | null;
}

export type { ToolId } from "./task";

export interface Submission {
  answer: HomeworkAnswer;
  actions: HomeworkAction[];
  durationMs: number;
  grade: GradeResult;
}

export interface SubmitOutcome {
  /** Said and shown once the answer is confirmed. */
  say: string;
  /** The graded items, when they may be shown (practice, homework); a test keeps them until the end. */
  grade?: GradeResult;
  /** What really happened (Motion Guide, "Confirmed"): "Saved on this device", "Saved" or "Handed in". */
  label: string;
  /** Whether Retry this item is offered when something is not yet right. Default true. */
  retry?: boolean;
  /** What a new attempt does to the old one, said beside Try again. */
  policy?: string;
  /** The next move after the result: Next task, Next topic, Back to my class. */
  next?: NextMove[];
}
export interface NextMove {
  label: string;
  href?: string;
  onClick?: () => void;
}
/** A send the page refused before it left: what to fix, and the control to fix it with. */
export interface SubmitRefusal {
  refused: string;
  fix?: { href: string; label: string };
}
export type SubmitResult = SubmitOutcome | SubmitRefusal | null;
const isRefusal = (r: SubmitResult): r is SubmitRefusal =>
  !!r && "refused" in r;

/**
 * The Diagram Lab (PAGES.md, "Shared block"): the same instrument on Explore, a topic, a live class,
 * homework and a test. The graph on the left (it stays in view on wide screens) and the controls on
 * the right; the supporting tools follow in the design plan's order. Keyboard alone and touch alone
 * each reach every control; sound and speech carry every fact.
 */
export function DiagramLab({
  doc,
  source,
  embed,
  startAt = null,
  task,
  taskLabel,
  onSubmit,
  submitLabel = "Submit",
  actions,
  onPoint,
  params: external,
  lockedBy,
  initialValues,
  onValues,
  tools = ALL_TOOLS,
  practice,
  sweepAt = null,
  caution = null,
}: Props) {
  const polite = useRef<HTMLDivElement>(null);
  const assertive = useRef<HTMLDivElement>(null);
  const appRef = useRef<HTMLDivElement>(null);
  const startBtn = useRef<HTMLButtonElement>(null);
  const stopBtn = useRef<HTMLButtonElement>(null);
  const settings = useVoiceSettings();
  const profile = useSoundProfile();
  const inputs = useInputs();
  const [engine, setEngine] = useState<LabEngine | null>(null);
  const { style, haptics } = useFeel();
  /** Tools opened by voice, and the two that can be started that way. */
  const [opened, setOpened] = useState({ tour: 0, ask: 0 });
  /** Offline opened this page for one saved tour: that tool is open on arrival and waits for Play. */
  const forTour = useSyncExternalStore(
    noop,
    () => askedTour(location.search) !== null,
    () => false,
  );
  const tour = useRef<{ play: () => void }>(null);
  const tutor = useRef<{ ask: (question: string) => void }>(null);
  const [relief, setRelief] = useState(false);
  /** The values while not exploring; while exploring the engine holds them. */
  const [draft, setDraft] = useState<Readonly<Record<string, number>>>(() =>
    Object.fromEntries(
      doc.params.map((p) => [p.id, initialValues?.[p.id] ?? p.value]),
    ),
  );
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);
  const [sendError, setSendError] = useState<SubmitRefusal | null>(null);
  /** Learn from the change: the key points as they were before the learner's latest change of a value. */
  const [reference, setReference] = useState<readonly KeyPoint[] | null>(null);
  const referenceNow = useRef<readonly KeyPoint[] | null>(null);
  const changing = useRef(false);
  /** Teacher values as last said aloud; a value that differs is marked until it settles. */
  const [settled, setSettled] = useState<Readonly<Record<string, number>>>(
    () => ({ ...(external ?? {}) }),
  );
  /** True when the browser did not let sound start: the Lab says so and still works without it. */
  const [soundOff, setSoundOff] = useState(false);
  /** Where a tour step, a tutor reply or the last exploration left the point. */
  const [moved, setMoved] = useState<P2 | null>(null);

  useEffect(() => {
    const e = new LabEngine(
      { polite: polite.current, assertive: assertive.current },
      false,
    );
    setEngine(e);
    return () => e.dispose();
  }, []);
  const state = useSyncExternalStore(
    engine?.subscribe ?? noop,
    () => engine?.state ?? null,
    () => null,
  );
  const active = state?.active ?? false;
  const params = active && state ? state.params : (external ?? draft);
  // Before exploring, the engine still says where the point begins and where the key points are.
  const values = external ?? draft;
  const before = useMemo(() => engineAt(doc, values), [doc, values]);
  const start = useMemo(() => restingPoint(doc, values), [doc, values]);
  const rest = moved ?? startAt ?? start;
  // Values set from outside (the teacher) reach the running explorer at once: the true curve redraws.
  useEffect(() => {
    if (!engine || !active || !external) return;
    for (const [id, value] of Object.entries(external))
      if (engine.state.params[id] !== value)
        engine.run({ type: "setParam", id, value });
  }, [engine, active, external]);
  // A teacher's change is said once, after the slider has been still for a moment; a newer change
  // cancels the pending sentence (Design Plan, "Live class"; Frame Atlas, live update).
  useEffect(() => {
    if (!lockedBy || !external) return;
    const changed = doc.params.filter(
      (p) => external[p.id] !== undefined && external[p.id] !== settled[p.id],
    );
    if (!changed.length) return;
    const t = setTimeout(() => {
      setSettled({ ...external });
      const who = lockedBy[0]!.toUpperCase() + lockedBy.slice(1);
      engine?.say(
        `${who} changed ${changed.map((p) => `${p.label} to ${speakNumber(external[p.id]!)}`).join(", ")}.`,
      );
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [engine, lockedBy, external, settled, doc.params]);
  useEffect(
    () => engine?.setVoice(settings.selfVoicing),
    [engine, settings.selfVoicing],
  );
  useEffect(() => engine?.setProfile(profile), [engine, profile]);

  // An arrow key before Start starts exploring, since that is what the learner asked for. The Blind
  // Persona Simulator found students pressing arrows again and again on a Lab that only told them how
  // to start. The latest `begin` is kept in a ref so the listener never calls a stale one.
  const beginRef = useRef<(focus?: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    if (active || !engine) return;
    let last = 0;
    const onKey = (e: KeyboardEvent) => {
      if (!/^Arrow/.test(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t?.closest(
          "input, select, textarea, [contenteditable=true], [role=application]",
        )
      )
        return;
      if (Date.now() - last < 4000) return;
      last = Date.now();
      e.preventDefault();
      engine.say("Starting the Lab. The arrow keys now move along the diagram.", "assertive");
      void beginRef.current(true);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [active, engine]);

  /** `focus` is false when it was started by voice: focus stays where the learner is. */
  beginRef.current = begin;
  async function begin(focus = true) {
    if (!engine) return;
    setOutcome(null);
    setSendError(null);
    await engine.start(doc, {
      params: values,
      at: rest,
      task,
      profile,
      style,
      voice: settings.selfVoicing,
      haptics,
    });
    // With a keyboard, focus goes into the explorer so the keys work at once; on a touch screen it
    // stays on Stop exploring, beside the pad. Nothing scrolls, in this page or in one that frames it.
    if (focus)
      focusSoon(() => (inputs.keys ? appRef.current : stopBtn.current), {
        preventScroll: true,
      });
    void engine.soundReady().then((ok) => setSoundOff(!ok));
  }

  /** Stop exploring: the point and the values stay where the learner left them. In a task, Stop task. */
  function stop() {
    if (!engine) return;
    const last = engine.state;
    engine.stop();
    if (task && !outcome)
      engine.say("Stopped. Your answer was not sent.", "assertive");
    setDraft(last.params);
    onValues?.(last.params);
    if (last.at) {
      setMoved(last.at);
      onPoint?.(last.at);
    }
    focusSoon(() => startBtn.current);
  }

  const run = (cmd: Command) => engine?.run(cmd) ?? false;

  /** Submit: the work stays visible while it is sent; only a confirmed answer shows its result. */
  async function submit() {
    const session = engine?.homework;
    if (!engine || !session || !onSubmit || sending) return;
    setSending(true);
    setSendError(null);
    const out = await onSubmit(session.submit()).catch(() => null);
    setSending(false);
    if (!out || isRefusal(out)) {
      const why = out ?? {
        refused:
          "Your answer was not sent. It is kept here: submit again when the connection is back.",
      };
      setSendError(why);
      engine.say(why.refused, "assertive");
      return;
    }
    setOutcome(out);
    engine.stop();
    // A graded answer sounds its score; a kept one (a test answer) only says it was saved.
    engine
      .sound()
      .play(out.grade?.graded ? soundForScore(out.grade.score) : "saved");
    engine.say(out.say, "assertive");
  }

  /** Put the point on a place: through the explorer while exploring, otherwise it simply rests there. */
  function putPoint(at: P2 | null) {
    if (!at) return;
    if (active) run({ type: "moveTo", x: at[0], y: at[1] });
    else setMoved(at);
  }

  /** Asked for from the strip at the top, the graph comes into view so its answer can be seen. */
  const inView = () =>
    document
      .getElementById("lab-instrument")
      ?.scrollIntoView({ block: "nearest" });

  /** What this diagram can do when asked by voice or by the tutor; the site does the rest (`runAction`). */
  function act(a: VoiceAction): boolean {
    switch (a.kind) {
      case "command":
        inView();
        if (!active) void begin(false).then(() => run(a.command));
        else run(a.command);
        return true;
      case "start":
        inView();
        if (!active) void begin(false);
        return true;
      case "stop":
        if (active) stop();
        return active;
      case "lock":
        return run({ type: "whereAmI" });
      case "repeat":
        if (active) engine?.repeat();
        return active;
      case "playTour":
        if (!tools.includes("tour")) return false;
        setOpened((o) => ({ ...o, tour: o.tour + 1 }));
        tour.current?.play();
        return true;
      case "askTutor":
        if (!tools.includes("ask")) return false;
        setOpened((o) => ({ ...o, ask: o.ask + 1 }));
        tutor.current?.ask(a.question);
        return true;
      default:
        return false;
    }
  }
  useVoiceActions(act);

  const report = useMemo(() => verifyTactileDoc(doc), [doc]);
  const unverified = doc.meta.verification.status !== "teacher_verified";
  const warning =
    caution ??
    (report.summary.fail > 0
      ? `${report.summary.fail} check${report.summary.fail > 1 ? "s" : ""} failed. A teacher should review this diagram before it is printed.`
      : unverified && report.summary.warn > 0
        ? "Not yet checked by a teacher. Review the warnings in the verification report before printing."
        : null);

  const curves = curvesOf(doc);
  const modes = modesOf(doc);
  // The engine's mode while exploring; before that, the mode it will start in for this diagram.
  const mode = active && state ? state.mode : before.mode;
  const at = sweepAt ?? (active ? (state?.at ?? null) : rest);
  const place = placePoint(doc.space, at);
  const points = active && state ? state.landmarks : before.landmarks;
  const onKey =
    place.kind === "on" && namesKeyPoints(task)
      ? keyPointAt(points, place.at, doc.space)
      : null;
  // With more than one curve, the one the point is on is drawn a little heavier.
  const focusCurve =
    curves > 1 && active && state?.elementId
      ? curvePath(doc, params, state.elementId)
      : [];
  const speakText = (text: string) => engine?.speak(text) ?? Promise.resolve();
  // Learn from the change: which key points moved since the learner's latest change of a value. Not
  // in a task that keeps key points unnamed: the comparison would name them.
  const changes: KeyPointChange[] =
    reference && namesKeyPoints(task)
      ? compareKeyPoints(reference, points, doc.space)
      : [];
  const lead = changes[0] ?? null;
  const changeText = lead ? changeSentence(lead) : null;

  /** A learner's change of a value: the first input of a gesture keeps the key points as they were. */
  function changeValue(id: string, v: number) {
    if (!changing.current) {
      changing.current = true;
      referenceNow.current = points;
      setReference(points);
    }
    if (active) run({ type: "setParam", id, value: v });
    else setDraft((q) => ({ ...q, [id]: v }));
  }
  function commitValue(id: string, label: string, v: number) {
    changing.current = false;
    const after =
      active && engine ? engine.state.params : { ...draft, [id]: v };
    onValues?.(after);
    // Said once the value settles: the new value and what moved, in the same words as the reading.
    const was = referenceNow.current;
    const moved =
      was && namesKeyPoints(task)
        ? compareKeyPoints(
            was,
            active && engine
              ? engine.state.landmarks
              : engineAt(doc, after).landmarks,
            doc.space,
          )[0]
        : undefined;
    engine?.say(
      `${label} ${speakNumber(v)}.${moved ? ` ${changeSentence(moved)}` : ""}`,
    );
  }

  return (
    <div className={s.lab}>
      <div ref={polite} className="sr-only" aria-live="polite" />
      <div ref={assertive} className="sr-only" aria-live="assertive" />

      {/* The instrument: Describe and the mode above the graph, the graph, its reading, the movement
          pad and Start or Stop under it (Storyboards, phone Lab), together in one screen on a phone and
          in view on a wide screen. */}
      <div id="lab-instrument" className={s.instrument} tabIndex={-1}>
        <div className={s.toolbar}>
          <button
            type="button"
            className="btn-link"
            onClick={() =>
              active
                ? run({ type: "describe" })
                : void begin().then(() => run({ type: "describe" }))
            }
          >
            Describe
          </button>
          {modes.length > 1 && (
            <div className={s.modes} role="group" aria-label="Mode">
              {modes.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={s.mode}
                  aria-pressed={mode === m}
                  onClick={() =>
                    active
                      ? run({ type: "setMode", mode: m })
                      : void begin().then(() =>
                          run({ type: "setMode", mode: m }),
                        )
                  }
                >
                  {m === "trace" ? "Trace" : m === "free" ? "Free" : "Walk"}
                </button>
              ))}
            </div>
          )}
        </div>
        <LabPlot
          doc={doc}
          params={params}
          point={at}
          landmarks={points}
          focusCurve={focusCurve}
          heard={state?.heard}
          pings={state?.pings}
          relief={relief}
          where={state?.where}
          landmark={state?.landmark}
          marks={{
            marks: state?.marks,
            edges: state?.edges,
            selected: state?.selected,
            numbered: true,
          }}
          compare={changes}
          label={`${spokenTitle(doc.meta.title)}, drawn by sound. Every part is also in the reading and the controls.`}
        />
        <div className={s.reading}>
          {at ? (
            <p
              key={`reading-${state?.landmark ?? 0}`}
              className="mono"
              data-key={onKey ? "" : undefined}
            >
              <span className={s.readingName}>
                {onKey
                  ? keyPointName(onKey.kind)
                  : (state?.element ?? <MathText text={doc.meta.title} />)}
              </span>
              <span>x {num(at[0])}</span>
              <span>
                {place.kind === "none"
                  ? "no value here"
                  : `y ${num(at[1])}${place.kind === "edge" ? `, ${place.side} the plot` : ""}`}
              </span>
              {active && modes.length > 1 && (
                <span className={s.readingMode}>
                  {mode === "trace"
                    ? "Trace"
                    : mode === "free"
                      ? "Free: anywhere on the page"
                      : "Walk"}
                </span>
              )}
            </p>
          ) : (
            <p>No point yet.</p>
          )}
          {state?.edge && <p className={s.edge}>End of curve</p>}
          {changeText && (
            <p key={changeText} className={s.change}>
              {changeText}
            </p>
          )}
        </div>
        {state?.description && (
          <div className={s.description}>
            <p>{state.description}</p>
            <button
              type="button"
              className="btn-link"
              onClick={() => engine?.closeDescription()}
            >
              Close the description
            </button>
          </div>
        )}
        <MovePad
          run={run}
          active={active}
          mode={mode}
          curves={curves}
          keyPoints
        />
        {!active && (
          <p className={s.padNote}>Start exploring to use these buttons.</p>
        )}
        {mode === "walk" && active && state?.said && (
          <p className={s.said}>{state.said}</p>
        )}
        {active && soundOff && (
          <p className={s.soundOff} role="status">
            Sound could not start on this device. The reading, the buttons and
            speech still work. Check the volume, then press Stop and Start
            again.
          </p>
        )}
        <div className={s.startRow}>
          {!active ? (
            <button
              ref={startBtn}
              type="button"
              className="btn btn-primary"
              onClick={() => void begin()}
              disabled={!engine}
            >
              <Icon name="play" />
              {task ? (outcome ? "Try again" : "Start") : "Start exploring"}
            </button>
          ) : (
            <button
              ref={stopBtn}
              type="button"
              className="btn btn-primary"
              onClick={stop}
            >
              <Icon name="stop" />
              {task ? "Stop task" : "Stop exploring"}
            </button>
          )}
          <button type="button" className="btn-link" onClick={stopAllAudio}>
            <Icon name="sound" />
            Stop all sound
          </button>
          {active && (
            <KeyField
              ref={appRef}
              label={`${spokenTitle(doc.meta.title)}. Arrow keys explore, L for key points, W for where am I, D to describe, Escape to stop.`}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  stop();
                  return;
                }
                engine?.key(e.nativeEvent);
              }}
            />
          )}
        </div>
      </div>

      <div className={s.controls}>
        {/* In a task the answer row comes first: beside the graph on a wide screen, straight after the
            movement buttons on a phone, so the instruction never scrolls away from the answer. */}
        {task && engine && (
          <Answers
            engine={engine}
            doc={doc}
            task={task}
            label={taskLabel}
            active={active}
            at={at}
            params={params}
            marks={state?.marks ?? []}
            edges={state?.edges ?? []}
            selected={state?.selected ?? null}
            submitLabel={submitLabel}
            sending={sending}
            outcome={outcome}
            sendError={sendError}
            onSubmit={onSubmit ? () => void submit() : null}
            onRetry={() => void begin()}
          />
        )}
        {task && actions}
        <section className={s.core} aria-labelledby="explore-h">
          <h2 id="explore-h" className={s.coreTitle}>
            Explore by sound
          </h2>
          <p className={s.instruction}>
            {inputs.keys
              ? active
                ? "Arrow keys move. L jumps between key points. W says where you are. Esc to stop."
                : "Start, then move with the arrow keys or the buttons. Pitch is height; left and right is x."
              : "Start, then move with the buttons under the graph. Pitch is height; left and right is x."}
          </p>
          <dl className={s.facts}>
            <div>
              <dt>{doc.space.x.label ?? "x"}</dt>
              <dd className="mono">
                {num(doc.space.x.min)} to {num(doc.space.x.max)}
                {doc.space.x.unit ? ` ${doc.space.x.unit}` : ""}
              </dd>
            </div>
            <div>
              <dt>{doc.space.y.label ?? "y"}</dt>
              <dd className="mono">
                {num(doc.space.y.min)} to {num(doc.space.y.max)}
                {doc.space.y.unit ? ` ${doc.space.y.unit}` : ""}
              </dd>
            </div>
            <div>
              <dt>Parts</dt>
              <dd className="mono">{partsOf(doc)}</dd>
            </div>
          </dl>

          <div className={s.movesMore} role="group" aria-label="More moves">
            <button
              type="button"
              className="btn-link"
              disabled={!active}
              onClick={() => run({ type: "home" })}
            >
              Start of curve
            </button>
            <button
              type="button"
              className="btn-link"
              disabled={!active}
              onClick={() => run({ type: "end" })}
            >
              End of curve
            </button>
            <button
              type="button"
              className="btn-link"
              disabled={!active || curves < 2}
              onClick={() => run({ type: "prevElement" })}
            >
              Previous curve
            </button>
          </div>

          {!task && actions}

          {doc.params.length > 0 && lockedBy && (
            <div className={s.locked}>
              <h3 className={s.sub}>Set by your {lockedBy}</h3>
              <dl className={s.facts}>
                {doc.params.map((p) => (
                  <div
                    key={p.id}
                    data-changed={
                      external && external[p.id] !== settled[p.id]
                        ? ""
                        : undefined
                    }
                  >
                    <dt>{p.label}</dt>
                    <dd className="mono">{num(params[p.id] ?? p.value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {doc.params.length > 0 && !lockedBy && (
            <fieldset className={s.params}>
              <legend>Values</legend>
              {doc.params.map((p) => (
                <ParamControl
                  key={p.id}
                  id={p.id}
                  label={p.label}
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={params[p.id] ?? p.value}
                  reset={p.value}
                  onInput={(v) => changeValue(p.id, v)}
                  onCommit={(v) => commitValue(p.id, p.label, v)}
                />
              ))}
            </fieldset>
          )}

          {inputs.touch && (
            <TouchSurface doc={doc} run={run} mode={mode} active={active} />
          )}
        </section>

        <div className={s.tools}>
          {engine && tools.includes("guide") && (
            <Tool id="guide" title="Sound guide" hint="What each sound means">
              <SoundGuide engine={engine} />
            </Tool>
          )}
          {engine && tools.includes("feel") && (
            <Tool
              id="feel"
              title="Sound and feel"
              hint="Style, voice, vibration, pitch"
            >
              <SoundFeel
                engine={engine}
                style={style}
                onStyle={(v) => {
                  saveFeel({ style: v });
                  engine.setStyle(v);
                }}
                haptics={haptics}
                onHaptics={(on) => {
                  saveFeel({ haptics: on });
                  engine.setHaptics(on);
                }}
                voice={settings.selfVoicing}
                onVoice={(on) => saveVoiceSettings({ selfVoicing: on })}
                profile={profile}
                onProfile={(p) => saveSoundProfile(p)}
              />
            </Tool>
          )}
          {tools.includes("tour") && (
            <Tool
              id="tour"
              title="Guided tour"
              hint="A narrator walks you through"
              opened={opened.tour + Number(forTour)}
            >
              <TourPanel
                handle={tour}
                doc={doc}
                source={source}
                speak={speakText}
                onPlace={putPoint}
              />
            </Tool>
          )}
          {tools.includes("ask") && (
            <Tool
              id="ask"
              title="Ask about this diagram"
              hint="Type or speak a question"
              opened={opened.ask}
            >
              <AskPanel
                handle={tutor}
                doc={doc}
                source={source}
                params={params}
                cursor={active ? (state?.at ?? null) : null}
                speak={speakText}
                onPlace={putPoint}
                practice={practice}
              />
            </Tool>
          )}
          {tools.includes("braille") && (
            <Tool
              id="braille"
              title="Braille line"
              hint="Read the curve on a display"
            >
              <BrailleLine
                doc={doc}
                params={params}
                explorer={active ? (engine?.explorerNow ?? null) : null}
                at={at}
                run={run}
              />
            </Tool>
          )}
          {tools.includes("copy") && (
            <Tool
              id="copy"
              title="Touch copy"
              hint="Print, emboss or 3D print it"
            >
              <TouchCopy
                doc={doc}
                params={params}
                warning={warning}
                relief={relief}
                onRelief={setRelief}
              />
            </Tool>
          )}
          {embed && tools.includes("share") && (
            <Tool
              id="share"
              title="Share"
              hint="Put this diagram on another page"
            >
              <EmbedCopy source={embed} title={doc.meta.title} />
            </Tool>
          )}
        </div>
      </div>
    </div>
  );
}

const noop = () => () => {};

/** A value: slider, step buttons and typed entry share one reading; the true diagram redraws at once. */
function ParamControl({
  id,
  label,
  min,
  max,
  step,
  value,
  reset,
  onInput,
  onCommit,
}: {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  reset: number;
  onInput: (v: number) => void;
  onCommit: (v: number) => void;
}) {
  const clamp = (v: number) =>
    Math.min(max, Math.max(min, Math.round(v / step) * step));
  const set = (v: number, commit: boolean) => {
    const c = clamp(v);
    onInput(c);
    if (commit) onCommit(c);
  };
  return (
    <div className={s.param}>
      <label htmlFor={`p-${id}`}>{label}</label>
      <div className={s.paramRow}>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label={`Decrease ${label}`}
          onClick={() => set(value - step, true)}
        >
          {"\u2212"}
        </button>
        <input
          id={`p-${id}`}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => set(Number(e.target.value), false)}
          onPointerUp={(e) => onCommit(Number(e.currentTarget.value))}
          onKeyUp={(e) => onCommit(Number(e.currentTarget.value))}
        />
        <button
          type="button"
          className="btn btn-secondary"
          aria-label={`Increase ${label}`}
          onClick={() => set(value + step, true)}
        >
          +
        </button>
        <input
          className={`${s.number} mono`}
          type="number"
          aria-label={`${label}, typed value`}
          min={min}
          max={max}
          step={step}
          value={Number(value.toFixed(4))}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && e.target.value !== "") set(v, false);
          }}
          onBlur={(e) => onCommit(clamp(Number(e.currentTarget.value)))}
        />
        <button
          type="button"
          className="btn-link"
          onClick={() => set(reset, true)}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

/** Answering (task contexts): Mark, Connect, Undo, the numbered answer list and Submit. */
/** A teacher's slider is said once it has been still this long, not at every step. */
const SETTLE_MS = 700;

/** "Lowest point was 0, -4. Now 0, -1. Up 3." The same words on screen and aloud. */
function changeSentence(c: KeyPointChange): string {
  const tiny = 1e-9;
  const up =
    Math.abs(c.dy) > tiny
      ? `${c.dy > 0 ? "up" : "down"} ${num(Math.abs(c.dy))}`
      : "";
  const across =
    Math.abs(c.dx) > tiny
      ? `${c.dx > 0 ? "right" : "left"} ${num(Math.abs(c.dx))}`
      : "";
  const move = [up, across].filter(Boolean).join(", ");
  return `${keyPointName(c.kind)} was ${num(c.from[0])}, ${num(c.from[1])}. Now ${num(c.to[0])}, ${num(c.to[1])}. ${move[0]!.toUpperCase()}${move.slice(1)}.`;
}

/**
 * The answer row (Design Plan, "Practise", "Homework"; Motion Guide, "Answers and confirmations"):
 * the task's label, its instruction and one line on how to answer, then Mark, Connect (also by
 * name), Undo, the numbered answer list and Submit. Submit names what is missing instead of sending an
 * empty answer, waits while the answer travels and shows only a confirmed result, then one next move.
 */
function Answers({
  engine,
  doc,
  task,
  label,
  active,
  at,
  params,
  marks,
  edges,
  selected,
  submitLabel,
  sending,
  outcome,
  sendError,
  onSubmit,
  onRetry,
}: {
  engine: LabEngine;
  doc: TactileDoc;
  task: Task;
  label?: string;
  active: boolean;
  at: P2 | null;
  params: Readonly<Record<string, number>>;
  marks: P2[];
  edges: [string, string][];
  selected: string | null;
  submitLabel: string;
  sending: boolean;
  outcome: SubmitOutcome | null;
  sendError: SubmitRefusal | null;
  /** Null when this work cannot be sent: the answers can still be practised. */
  onSubmit: (() => void) | null;
  onRetry: () => void;
}) {
  const name = (id: string) =>
    doc.elements.find((e) => e.id === id)?.label ?? id;
  const parts = answerParts(task);
  const nodes = parts.connect
    ? doc.elements.filter((e) => e.type === "node")
    : [];
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const gap = answerGap(task, { marks: marks.length, edges: edges.length });
  const values = parts.values ? doc.params : [];
  const empty =
    !marks.length &&
    !edges.length &&
    !selected &&
    !values.length &&
    !parts.point;
  const notYet =
    outcome?.grade?.graded &&
    outcome.grade.score < 100 &&
    outcome.retry !== false;
  return (
    <section className={s.answers} aria-labelledby="answers-h">
      {label && <p className={s.taskLabel}>{label}</p>}
      <h3 id="answers-h" className={s.taskPrompt}>
        {task.prompt}
      </h3>
      <p className={s.meaning}>{TASK_HELP[task.kind]}</p>
      {(parts.mark || nodes.length > 0) && (
        <div className={s.row}>
          {parts.mark && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!active}
              onClick={() => engine.mark()}
            >
              Mark this point (M)
            </button>
          )}
          {nodes.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!active}
              onClick={() => engine.connect()}
            >
              {selected
                ? `Connect ${name(selected)} to here (C)`
                : "Connect from here (C)"}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!active || (!marks.length && !edges.length && !selected)}
            onClick={() => engine.undo()}
          >
            Undo (U)
          </button>
        </div>
      )}
      {nodes.length > 1 && (
        <fieldset className={s.connectBy}>
          <legend>Connect by name</legend>
          <label>
            From
            <select
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              disabled={!active}
            >
              <option value="">Choose a junction</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {name(n.id)}
                </option>
              ))}
            </select>
          </label>
          <label>
            To
            <select
              value={to}
              onChange={(e) => setTo(e.target.value)}
              disabled={!active}
            >
              <option value="">Choose a junction</option>
              {nodes
                .filter((n) => n.id !== from)
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {name(n.id)}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!active || !from || !to || from === to}
            onClick={() => {
              const a = nodeAt(doc, from);
              const b = nodeAt(doc, to);
              if (a && b) engine.connectAt([a, b]);
              setFrom("");
              setTo("");
            }}
          >
            Connect
          </button>
        </fieldset>
      )}
      <ol className={s.answerList} aria-label="Your answer">
        {marks.map((m, i) => (
          <li key={`m${i}`}>
            Mark {i + 1} at x {num(m[0])}, y {num(m[1])}
            {at && Math.hypot(at[0] - m[0], at[1] - m[1]) < 1e-6
              ? " (the point is here)"
              : ""}
          </li>
        ))}
        {edges.map(([a, b]) => (
          <li key={`${a}-${b}`}>
            Connected {name(a)} to {name(b)}
          </li>
        ))}
        {selected && <li>Waiting for the second end, from {name(selected)}</li>}
        {parts.point && at && (
          <li>
            The point at x {num(at[0])}, y {num(at[1])}
          </li>
        )}
        {values.map((p) => (
          <li key={p.id}>
            {p.label} = {num(params[p.id] ?? p.value)}
          </li>
        ))}
      </ol>
      {empty && (
        <p className={s.meaning}>
          No answers yet. Start, then answer as the task asks.
        </p>
      )}
      {onSubmit && !outcome && (
        <>
          <p className={s.row}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!active || sending || !!gap}
              aria-describedby={gap ? "answer-gap" : undefined}
              onClick={onSubmit}
            >
              {sending ? "Sending your answer" : submitLabel}
            </button>
          </p>
          {active && gap && (
            <p id="answer-gap" className={s.meaning}>
              {gap}
            </p>
          )}
        </>
      )}
      <RequestStatus
        state={
          sending
            ? { kind: "pending", label: "Sending your answer" }
            : sendError
              ? {
                  kind: "error",
                  message: sendError.refused,
                  fix: sendError.fix,
                }
              : outcome
                ? { kind: "done", label: outcome.label, detail: outcome.say }
                : { kind: "idle" }
        }
      />
      {outcome?.grade && outcome.grade.items.length > 0 && (
        <ul className={s.grade}>
          {outcome.grade.items.map((item, i) => (
            <li key={i} data-ok={item.ok || undefined}>
              <strong>{item.ok ? "Right" : "Not yet"}</strong> {item.message}
            </li>
          ))}
        </ul>
      )}
      {outcome && (notYet || outcome.next?.length || outcome.policy) && (
        <div className={s.next}>
          {outcome.policy && <p className={s.meaning}>{outcome.policy}</p>}
          <p className={s.row}>
            {notYet && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onRetry}
              >
                Retry this item
              </button>
            )}
            {outcome.next?.map((m) =>
              m.href ? (
                <Link
                  key={m.label}
                  href={m.href}
                  className={notYet ? "btn btn-secondary" : "btn btn-primary"}
                >
                  {m.label}
                </Link>
              ) : (
                <button
                  key={m.label}
                  type="button"
                  className={notYet ? "btn btn-secondary" : "btn btn-primary"}
                  onClick={m.onClick}
                >
                  {m.label}
                </button>
              ),
            )}
          </p>
        </div>
      )}
    </section>
  );
}
