"use client";

import { useEffect, useRef, useState } from "react";
import { answerExactly } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import type { TourSource } from "./TourPlayer";
import { useVoiceActions } from "./VoiceControl";
import { playUrl, useVoiceSettings } from "./voiceSettings";

/**
 * AI Audio Tutor panel (F15). The student types (or dictates) a question about the diagram;
 * the answer is spoken through the student's own voice or screen reader and, when it is about one
 * key point, the sound cursor moves there. Questions with an exact answer (slope, roots, current,
 * angles: ADR-029) are answered here by the engine, instantly and offline. Other questions go to
 * the tutor, which works only on diagrams the server can vouch for.
 */

type Turn = { role: "student" | "tutor"; text: string };

type Props = {
  doc: TactileDoc;
  source: TourSource | null;
  params?: Record<string, number>;
  cursor?: [number, number] | null;
  /** Speak with the student's chosen voice or screen reader. */
  speak: (text: string) => Promise<void>;
  /** Move the sound cursor to a place on the diagram. */
  onFocus?: (at: [number, number]) => void;
};

const SUGGESTIONS = ["What am I listening to?", "Give me a hint about the key points.", "Where am I right now?"];

/** The panel's own lines in Urdu (ADR-061); other languages hear them in English. */
const URDU_LINES: Record<string, string> = {
  thinking: "ٹیوٹر سوچ رہا ہے۔",
  rate_limited: "اس نیٹ ورک سے ابھی بہت سے سوال آئے ہیں۔ چند منٹ انتظار کریں۔",
  daily_ai_budget_reached: "ٹیوٹر آج کا بجٹ استعمال کر چکا ہے۔ کل واپس آئے گا۔",
  not_found: "ٹیوٹر یہ خاکہ نہیں کھول سکتا۔",
  unavailable: "ٹیوٹر ابھی دستیاب نہیں۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔",
};

const ERRORS: Record<string, string> = {
  rate_limited: "Too many questions from this network right now. Please wait a few minutes.",
  daily_ai_budget_reached: "The tutor has used today's budget. It will be back tomorrow.",
  not_found: "The tutor cannot open this diagram.",
};

type Recognition = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };

export default function TutorPanel({ doc, source, params, cursor, speak, onFocus }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [listening, setListening] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const recRef = useRef<Recognition | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [settings] = useVoiceSettings();
  const urdu = settings.speechLanguage === "ur";
  const line = (key: string, english: string) => (urdu && URDU_LINES[key]) || english;

  // A new diagram starts a new conversation.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTurns([]);
    setStatus("");
  }, [doc]);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanDictate(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
  }, []);

  async function ask(text: string) {
    const q = text.trim().slice(0, 300);
    if (!q || busy) return;
    const exact = answerExactly(doc, q, { params, cursor: cursor ?? null });
    if (exact) {
      setTurns((t) => [...t, { role: "student", text: q }, { role: "tutor", text: exact.say }]);
      setQuestion("");
      setStatus("");
      if (exact.focus) onFocus?.(exact.focus.at);
      await speak(exact.say);
      inputRef.current?.focus();
      return;
    }
    if (!source) {
      const m = "I can only compute exact answers for this diagram, such as the slope or the roots. The tutor works on the examples, library diagrams, photos and equations.";
      setStatus(m);
      void speak(m);
      return;
    }
    setBusy(true);
    setStatus(line("thinking", "The tutor is thinking."));
    void speak(line("thinking", "The tutor is thinking."));
    const history = turns.slice(-6);
    setTurns((t) => [...t, { role: "student", text: q }]);
    setQuestion("");
    const res = await fetch("/api/tutor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        source,
        question: q,
        history,
        params,
        cursor: cursor ?? null,
        language: settings.speechLanguage,
        voice: settings.narrator === "natural" ? { voice: settings.voice, style: settings.style, speed: settings.speed } : undefined,
      }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { answer?: string; focus?: { at: [number, number] } | null; error?: string; audioUrl?: string | null } | null;
    setBusy(false);
    if (!res?.ok || !body?.answer) {
      const code = body?.error && ERRORS[body.error] ? body.error : "unavailable";
      const message = line(code, ERRORS[code] ?? "The tutor is not available right now. Please try again in a moment.");
      setStatus(message);
      void speak(message);
      return;
    }
    const answer = body.answer;
    setTurns((t) => [...t, { role: "tutor", text: answer }]);
    setStatus("");
    if (body.focus) onFocus?.(body.focus.at);
    audioRef.current ??= new Audio();
    const played = body.audioUrl ? await playUrl(body.audioUrl, audioRef.current) : false;
    if (!played) await speak(answer);
    inputRef.current?.focus();
  }

  // Voice commands (ADR-022): "ask the tutor ..." and spoken questions.
  useVoiceActions((action) => {
    if (action.kind !== "askTutor") return false;
    setQuestion(action.question);
    void ask(action.question);
    return true;
  });

  function dictate() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = doc.meta.locale ?? "en-US";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = e.results[0]?.[0]?.transcript ?? "";
      setQuestion(said);
      if (said) void ask(said);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <section className="pv-export" aria-labelledby="tutor-h">
      <h2 id="tutor-h">Ask the tutor</h2>
      <p>Ask anything about this diagram. The tutor gives hints first, so you can find the answer by listening, and moves the sound to the point it talks about.</p>
      {!source ? (
        <p className="pv-caption">The tutor works on the examples, library diagrams, photos and equations. Open one of those to ask questions.</p>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(question);
            }}
          >
            <label htmlFor="tutor-q">Your question</label>{" "}
            <input
              id="tutor-q"
              ref={inputRef}
              value={question}
              maxLength={300}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Where is the lowest point?"
              autoComplete="off"
              disabled={busy}
            />{" "}
            <button type="submit" className="pv-btn pv-btn-primary" disabled={busy || !question.trim()}>
              Ask
            </button>{" "}
            {canDictate && (
              <button type="button" className="pv-btn" onClick={dictate} aria-pressed={listening} disabled={busy}>
                {listening ? "Stop listening" : "Speak your question"}
              </button>
            )}
          </form>
          <div className="pv-actions" role="group" aria-label="Quick questions">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="pv-btn" onClick={() => void ask(s)} disabled={busy}>
                {s}
              </button>
            ))}
          </div>
          {/* Spoken through speak(); not a live region, so screen readers do not hear it twice. */}
          <p className="pv-caption">{status}</p>
          {turns.length > 0 && (
            <ol className="pv-tutor-log" aria-label="Conversation">
              {turns.map((t, i) => (
                <li key={i} className={t.role === "tutor" ? "is-tutor" : "is-student"}>
                  <strong>{t.role === "tutor" ? "Tutor" : "You"}:</strong> {t.text}
                </li>
              ))}
            </ol>
          )}
          <p className="pv-caption">Answers come from Amazon Bedrock with Guardrails. They are checked against this diagram, and nothing you type is saved.</p>
        </>
      )}
    </section>
  );
}
