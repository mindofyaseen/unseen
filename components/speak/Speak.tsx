"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useSpeaker } from "@/components/learn/useSpeaker";
import { useVoiceSettings } from "@/components/settings/voice";
import { Icon } from "@/components/ui/Icon";
import { RequestStatus } from "@/components/ui/Request";
import { leavePage } from "@/components/ui/origin";
import { Said } from "@/components/ui/Said";
import { useShortcut } from "@/components/ui/shortcuts";
import { useSheet } from "@/components/ui/useSheet";
import { brainNavigated, listenForBrainEvents } from "./brain";
import { useCanListen } from "./recognition";
import {
  answer,
  close,
  connect,
  release,
  toggleListening,
  type,
  useSpeak,
} from "./session";
import s from "./speak.module.css";

/**
 * Ask by voice, in the same place on every page. It turns live only when the microphone is really on. In a
 * browser that cannot listen the same button opens the strip to type a question in.
 */
export function SpeakButton() {
  const canListen = useCanListen();
  const { phase } = useSpeak();
  const typed = canListen === false;
  const on = phase === "asking" || phase === "listening";
  return (
    <button
      id="speak"
      type="button"
      className={s.button}
      data-live={phase === "listening" || undefined}
      aria-pressed={typed ? undefined : on}
      aria-keyshortcuts="V"
      aria-label={typed ? "Ask a question" : "Ask by voice"}
      onClick={typed ? type : toggleListening}
    >
      <Icon name={typed ? "bubble" : "mic"} />
      <span className={s.ask}>
        Ask<span className={s.how}>{typed ? " a question" : " by voice"}</span>
      </span>
    </button>
  );
}

/** Held longer than this, V is push to talk: letting go stops. A shorter tap leaves it listening. */
const HOLD_MS = 400;
/** Keys that move around the page without starting to use it. */
const PASSING = /^(Tab|Shift|Control|Alt|Meta|Escape|v)$/i;

/**
 * The strip (PLAN 5b, "Speak"): your words as they are heard, then who answered and what was done, and
 * a field to type the same things. It sits under the header, and at the top of the screen once the
 * header has scrolled away. Going back to the page puts it away; Escape stops listening first.
 */
export function SpeakStrip() {
  const router = useRouter();
  const canListen = useCanListen();
  const { regions, say } = useSpeaker();
  const { open, phase, words, answer: got, typing } = useSpeak();
  const { sheet } = useSheet(open);
  const { speechLanguage } = useVoiceSettings();
  const [text, setText] = useState("");
  const strip = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pressed = useRef(0);
  const on = phase === "asking" || phase === "listening";

  // One voice brain context per session: pages report with the "unseen:brain" event.
  const path = usePathname();
  useEffect(() => listenForBrainEvents(), []);
  useEffect(() => void brainNavigated(path ?? "/"), [path]);
  useEffect(
    () =>
      connect({
        go: (href) => {
          leavePage();
          router.push(href);
        },
        say,
      }),
    [router, say],
  );
  useEffect(() => {
    if (open)
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
  }, [open]);
  useEffect(() => {
    if (typing) field.current?.focus();
  }, [typing]);

  useShortcut(
    "v",
    () => {
      pressed.current = performance.now();
      if (canListen) toggleListening();
      else type();
    },
    () => {
      if (performance.now() - pressed.current > HOLD_MS) release();
    },
  );

  function dismiss() {
    const inside = strip.current?.contains(document.activeElement);
    close();
    if (inside) (opener.current ?? document.getElementById("speak"))?.focus();
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const inside = strip.current?.contains(e.target as Node);
    if (e.key === "Escape" && (on || inside)) {
      // The strip is the top layer: this Escape is for it, not for the diagram underneath.
      e.preventDefault();
      e.stopPropagation();
      dismiss();
    } else if (!on && phase === "idle" && !inside && !PASSING.test(e.key))
      close();
  });
  const onPointer = useEffectEvent((e: PointerEvent) => {
    const at = e.target as Element;
    if (
      phase === "idle" &&
      !strip.current?.contains(at) &&
      !at.closest("#speak")
    )
      close();
  });
  useEffect(() => {
    if (!open) return;
    addEventListener("keydown", onKey, true);
    addEventListener("pointerdown", onPointer, true);
    return () => {
      removeEventListener("keydown", onKey, true);
      removeEventListener("pointerdown", onPointer, true);
    };
  }, [open]);

  return (
    <div className={s.dock}>
      {regions}
      <section
        ref={strip}
        aria-label="Speak to Unseen"
        className={`sheet ${s.strip}`}
        {...sheet}
      >
        <div className={s.heard}>
          {phase === "asking" && <p>Asking to use the microphone.</p>}
          {phase === "listening" && (
            <p className={s.live}>
              <span className={s.mark} aria-hidden="true" />
              {words ? (
                <Said text={words} speech={speechLanguage} />
              ) : (
                "Listening. Say a command, or ask a question."
              )}
            </p>
          )}
          {!on && words && (
            <p className={s.words}>
              <span className={s.who}>You</span>{" "}
              <Said text={words} speech={speechLanguage} />
            </p>
          )}
          {phase === "thinking" && (
            <RequestStatus
              state={{ kind: "pending", label: "Working on it" }}
            />
          )}
          {got && (
            <p>
              <span className={s.who}>{got.from}</span>{" "}
              <Said text={got.text} speech={speechLanguage} />{" "}
              {got.link && <a href={got.link.href}>{got.link.label}</a>}
            </p>
          )}
          {!on && !words && !got && (
            <p className={s.hint}>
              Try &quot;next point&quot;, &quot;open Lessons&quot; or &quot;plot
              y equals x squared&quot;.
            </p>
          )}
        </div>
        {on ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={toggleListening}
          >
            <Icon name="stop" />
            Stop listening
          </button>
        ) : (
          <form
            className={s.form}
            onSubmit={(e) => {
              e.preventDefault();
              const words = text.trim();
              if (!words) return field.current?.focus();
              setText("");
              void answer([words]);
            }}
          >
            <label className={s.field}>
              Type a command or a question
              <input
                ref={field}
                value={text}
                maxLength={300}
                autoComplete="off"
                enterKeyHint="send"
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={phase === "thinking"}
            >
              Ask
            </button>
          </form>
        )}
        <button type="button" className="btn-link" onClick={dismiss}>
          Close
        </button>
      </section>
    </div>
  );
}
