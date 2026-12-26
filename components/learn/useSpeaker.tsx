"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { SpeechBridge } from "@unseen/engine";
import { useVoiceSettings } from "@/components/settings/voice";

type Priority = "polite" | "assertive";

/**
 * Speech for a page (not the Lab, which has its own). `say` announces once through a live region,
 * polite unless the news cannot wait, and with the built-in voice when Speak aloud is on. `settle`
 * says a changing value once it has been still for a moment; a newer value cancels the pending one
 * (a filter count, a slider). `read` reads text aloud with the device voice because the learner
 * asked for it, telling which paragraph is being read, and `stop` ends any reading. The regions are
 * always mounted, so the first message is heard.
 *
 * The functions keep their identity for the life of the page, so effects and callbacks that
 * use them never rerun because of them; the current voice setting is read when they are called.
 */
export interface Speaker {
  regions: ReactNode;
  say: (text: string, priority?: Priority) => void;
  settle: (text: string, ms?: number) => void;
  /** Like `say`, and resolves when it has probably been heard, for a sound that must come after it. */
  tell: (text: string) => Promise<void>;
  read: (
    paragraphs: readonly string[],
    onParagraph?: (index: number | null) => void,
  ) => Promise<boolean>;
  stop: () => void;
}

export function useSpeaker(): Speaker {
  const settings = useVoiceSettings();
  const selfVoicing = useRef(settings.selfVoicing);
  const polite = useRef<HTMLDivElement>(null);
  const assertive = useRef<HTMLDivElement>(null);
  const bridge = useRef<SpeechBridge | null>(null);
  const reader = useRef<SpeechBridge | null>(null);
  const pending = useRef<number | null>(null);
  useEffect(() => {
    selfVoicing.current = settings.selfVoicing;
  }, [settings.selfVoicing]);
  useEffect(
    () => () => {
      bridge.current?.detach();
      reader.current?.detach();
      if (pending.current) window.clearTimeout(pending.current);
    },
    [],
  );

  /** The page's one voice, in the mode the learner has chosen now. */
  const voice = useCallback(() => {
    bridge.current ??= new SpeechBridge({
      mode: "screen-reader",
      politeRegion: polite.current,
      assertiveRegion: assertive.current,
    });
    bridge.current.setMode(selfVoicing.current ? "voice" : "screen-reader");
    return bridge.current;
  }, []);
  const say = useCallback(
    (text: string, priority: Priority = "polite") =>
      voice().say({ text, priority }),
    [voice],
  );
  const tell = useCallback((text: string) => voice().speak(text), [voice]);

  const settle = useCallback(
    (text: string, ms = 600) => {
      if (pending.current) window.clearTimeout(pending.current);
      pending.current = window.setTimeout(() => {
        pending.current = null;
        say(text);
      }, ms);
    },
    [say],
  );

  const stop = useCallback(() => {
    reader.current?.detach();
    reader.current = null;
  }, []);

  /** Reads the paragraphs in order; resolves true when all were read, false when stopped. */
  const read = useCallback(
    async (
      paragraphs: readonly string[],
      onParagraph?: (index: number | null) => void,
    ) => {
      stop();
      const me = new SpeechBridge({ mode: "voice" });
      reader.current = me;
      for (const [i, p] of paragraphs.entries()) {
        if (reader.current !== me) break;
        onParagraph?.(i);
        await me.speak(p, "polite");
      }
      const done = reader.current === me;
      if (done) reader.current = null;
      onParagraph?.(null);
      return done;
    },
    [stop],
  );

  const regions = (
    <>
      <div ref={polite} className="sr-only" aria-live="polite" />
      <div ref={assertive} className="sr-only" aria-live="assertive" />
    </>
  );
  return { regions, say, settle, tell, read, stop };
}
