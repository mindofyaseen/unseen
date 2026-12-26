"use client";

import { MathText } from "@/components/ui/MathText";
import { Said } from "@/components/ui/Said";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { answerExactly, isVoiceAction } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { loadMemory } from "@/components/settings/memory";
import { playUrl, useVoiceSettings } from "@/components/settings/voice";
import {
  PAGE_ONLY,
  describeAction,
  runAction,
} from "@/components/speak/actions";
import {
  ENDING_TEXT,
  listen,
  useCanListen,
  type Listening,
} from "@/components/speak/recognition";
import { failureWords } from "@/components/ui/failures";
import { Icon } from "@/components/ui/Icon";
import { formatPoint } from "./format";
import type { DocSource } from "./source";
import s from "./lab.module.css";

type Via = "engine" | "model" | "grammar" | "none";
interface Turn {
  id: number;
  role: "student" | "reply";
  text: string;
  pending?: boolean;
  via?: Via;
  failed?: boolean;
  focus?: [number, number] | null;
}

const QUICK = [
  "What am I listening to?",
  "Give me a hint about the key points.",
  "Where am I right now?",
];
const VIA_LABEL: Record<Via, string> = {
  engine: "Calculated from the diagram",
  model: "Tutor",
  grammar: "Command",
  none: "Unseen",
};
const ERRORS: Record<string, string> = {
  rate_limited:
    "Too many questions from this network right now. Ask again {again}.",
  daily_ai_budget_reached:
    "The tutor has used today's budget. Questions with an exact answer still work.",
  unavailable:
    "The tutor is not available right now. Questions with an exact answer still work.",
  not_found:
    "The tutor cannot open this diagram. Questions with an exact answer still work.",
};

interface Props {
  doc: TactileDoc;
  source: DocSource | null;
  params: Readonly<Record<string, number>>;
  cursor: [number, number] | null;
  speak: (text: string) => Promise<void>;
  /** Put the point back on a place the reply was about. */
  onPlace: (at: [number, number]) => void;
  /**
   * During practice: the task and the hint rung reached. Questions then go to the practice tutor
   * (`POST /api/tutor` with `practice`), which guides and, below the third rung, never states the answer.
   */
  practice?: { id: string; rung: number };
  /** For a question asked with Speak: it joins this conversation. */
  handle?: Ref<{ ask: (question: string) => void }>;
}

/**
 * Ask about this diagram (PLAN 5b). One entry point: `POST /api/assistant`, which routes a phrase to
 * a command, an exact engine answer, the model or the grounded tutor and says which. Exact answers
 * are also calculated in the browser first, so they work with no connection. A question joins the
 * conversation at once with a pending line; the reply replaces that line in place and is spoken.
 */
export function AskPanel({
  doc,
  source,
  params,
  cursor,
  speak,
  onPlace,
  practice,
  handle,
}: Props) {
  const router = useRouter();
  const settings = useVoiceSettings();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const canListen = useCanListen();
  const [listening, setListening] = useState(false);
  /** Why nothing was heard, beside the button that asked. */
  const [unheard, setUnheard] = useState("");
  const microphone = useRef<Listening | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const askBtn = useRef<HTMLButtonElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const ids = useRef(0);

  // A new diagram starts a new conversation.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTurns([]);
  }, [doc.id]);

  const replace = (id: number, next: Partial<Turn>) =>
    setTurns((t) =>
      t.map((x) => (x.id === id ? { ...x, ...next, pending: false } : x)),
    );

  async function say(text: string, audioUrl?: string | null) {
    audio.current ??= new Audio();
    const played = audioUrl ? await playUrl(audioUrl, audio.current) : false;
    if (!played) await speak(text);
  }

  async function ask(raw: string) {
    const q = raw.trim().slice(0, 300);
    if (!q || busy) return;
    const qid = ++ids.current;
    const rid = ++ids.current;
    setTurns((t) => [
      ...t,
      { id: qid, role: "student", text: q },
      {
        id: rid,
        role: "reply",
        text: "Working on your question.",
        pending: true,
      },
    ]);
    setQuestion("");
    // In practice below the third rung an exact answer would give the task away: the practice tutor decides.
    const exact =
      practice && practice.rung < 3
        ? null
        : answerExactly(doc, q, { params: { ...params }, cursor });
    if (exact) {
      const focus = exact.focus
        ? ([exact.focus.at[0], exact.focus.at[1]] as [number, number])
        : null;
      replace(rid, { text: exact.say, via: "engine", focus });
      if (focus) onPlace(focus);
      await say(exact.say);
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const offline =
        "There is no connection. Questions with an exact answer, such as the vertex, the roots or the slope, still work.";
      replace(rid, { text: offline, via: "none", failed: true });
      setQuestion(q);
      await say(offline);
      return;
    }
    setBusy(true);
    const history = turns
      .filter((t) => !t.pending && !t.failed)
      .slice(-6)
      .map((t) => ({
        role: t.role === "student" ? "student" : "tutor",
        text: t.text,
      }));
    const voice =
      settings.narrator === "natural"
        ? {
            voice: {
              voice: settings.voice,
              style: settings.style,
              speed: settings.speed,
            },
          }
        : {};
    const res = practice
      ? await fetch("/api/tutor", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            source,
            question: q,
            history,
            params,
            cursor,
            practice,
            language: settings.speechLanguage,
            ...voice,
          }),
        }).catch(() => null)
      : await fetch("/api/assistant", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            text: q,
            ...(source ? { source } : {}),
            history,
            params,
            cursor,
            memory: loadMemory(),
            language: settings.speechLanguage,
            ...voice,
          }),
        }).catch(() => null);
    const reply = (await res?.json().catch(() => null)) as {
      say?: string;
      answer?: string;
      action?: unknown;
      focus?: { at: [number, number] } | null;
      via?: Via;
      audioUrl?: string | null;
      error?: string;
    } | null;
    // The tutor answers with `answer`, the assistant with `say`: one reply either way.
    const body = reply
      ? {
          ...reply,
          say: reply.say ?? reply.answer,
          via: reply.via ?? ("model" as Via),
        }
      : null;
    setBusy(false);
    const action = isVoiceAction(body?.action) ? body.action : null;
    if (!res?.ok || !body || (!body.say && !action)) {
      const message = failureWords(body?.error, {
        own: ERRORS,
        retryAfter: res?.headers.get("retry-after"),
        fallback:
          "The tutor did not answer. Your question is back in the field: ask again in a moment.",
      });
      replace(rid, { text: message, via: "none", failed: true });
      setQuestion(q);
      await say(message);
      return;
    }
    // An action the reply asks for: the Lab does its own moves, the site opens pages and settings.
    const done = action
      ? runAction(action, (href) => router.push(href), body.say)
      : "";
    const text =
      done === null
        ? PAGE_ONLY
        : done || body.say || (action ? describeAction(action) : "");
    const focus = body.focus
      ? ([body.focus.at[0], body.focus.at[1]] as [number, number])
      : null;
    replace(rid, { text, via: body.via ?? "model", focus });
    if (focus) onPlace(focus);
    // The Lab has already said the result of its own move.
    if (text === body.say || !action) await say(text, body.audioUrl);
    else if (done !== "") await say(text);
  }
  useImperativeHandle(handle, () => ({ ask: (q: string) => void ask(q) }));

  /** The words appear in the field as they are heard; nothing is sent until Ask is pressed. */
  function dictate() {
    if (microphone.current) return microphone.current.stop();
    setUnheard("");
    microphone.current = listen({
      language: settings.speechLanguage,
      onLive: () => setListening(true),
      onWords: setQuestion,
      onEnd: (ending) => {
        microphone.current = null;
        setListening(false);
        if (ending.kind !== "heard" && ending.kind !== "stopped")
          setUnheard(ENDING_TEXT[ending.kind]);
        askBtn.current?.focus();
      },
    });
  }

  return (
    <div className={s.toolContent}>
      <p className={s.meaning}>
        About <MathText text={doc.meta.title} />
        {cursor ? `, at ${formatPoint(cursor)}` : ""}.
      </p>
      <form
        className={s.askForm}
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <label htmlFor="ask-q">Your question</label>
        <input
          id="ask-q"
          ref={field}
          value={question}
          maxLength={300}
          autoComplete="off"
          onChange={(e) => setQuestion(e.target.value)}
        />
        <div className={s.row}>
          <button
            ref={askBtn}
            type="submit"
            className="btn btn-primary"
            disabled={busy || !question.trim()}
          >
            <Icon name="bubble" />
            {busy ? "Asking" : "Ask"}
          </button>
          {canListen && (
            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={listening}
              onClick={dictate}
              disabled={busy}
            >
              <Icon name="mic" />
              {listening ? "Stop listening" : "Speak your question"}
            </button>
          )}
        </div>
        {listening && (
          <p className={s.meaning}>
            Listening for the diagram tutor. Your words appear in the field;
            press Ask when they are right.
          </p>
        )}
        {unheard && (
          <p className={s.meaning} role="status">
            {unheard}
          </p>
        )}
      </form>
      <div className={s.quick} role="group" aria-label="Quick questions">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            className="btn-link"
            onClick={() => {
              setQuestion(q);
              askBtn.current?.focus();
            }}
          >
            {q}
          </button>
        ))}
      </div>
      {turns.length > 0 && (
        <ol className={s.conversation} aria-label="Conversation">
          {turns.map((t, i) => (
            <li
              key={t.id}
              id={i === turns.length - 1 ? "ask-latest" : undefined}
              data-role={t.role}
              data-pending={t.pending || undefined}
              data-failed={t.failed || undefined}
              data-newest={
                (i === turns.length - 1 && t.role === "reply" && !t.pending) ||
                undefined
              }
            >
              <span className={s.speaker}>
                {t.role === "student"
                  ? "You"
                  : t.via
                    ? VIA_LABEL[t.via]
                    : "Reply"}
              </span>
              <Said text={t.text} speech={settings.speechLanguage} />
              {t.focus && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => onPlace(t.focus!)}
                >
                  <Icon name="where" />
                  Return to point {formatPoint(t.focus)}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {turns.length > 4 && (
        <p>
          <a href="#ask-latest">Jump to latest</a>
        </p>
      )}
      <p className={s.meaning}>
        Answers are checked against this diagram. Nothing you type is saved.
      </p>
    </div>
  );
}
