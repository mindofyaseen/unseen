"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SpeechBridge } from "@unseen/engine";
import { onMicStarting, onStopAllAudio } from "@/components/lab/audioBus";
import { PAGES } from "@/components/page/pages";
import {
  loadVoiceSettings,
  playUrl,
  useVoiceSettings,
} from "@/components/settings/voice";

/** The page's name and what it is for, when the narrator cannot be reached or has nothing for it. */
const introduce = (path: string) => {
  const page = Object.values(PAGES).find((p) => p.href === path);
  return page
    ? `${page.title}. ${page.purpose}`
    : `${document.title.replace(/: Unseen$/, "")}.`;
};

/**
 * Speaking aloud (ADR-022, PLAN 5b): with Speak aloud on, each page says its name and what it is for
 * when you arrive, once, in the chosen voice. Any key or press silences it, as with a screen reader.
 * With it off this does nothing at all.
 */
export function PageVoice() {
  const path = usePathname();
  const { selfVoicing } = useVoiceSettings();
  useEffect(() => {
    if (!selfVoicing) return;
    let quiet = false;
    const audio = new Audio();
    const voice = new SpeechBridge({ mode: "voice" });
    const hush = () => {
      quiet = true;
      audio.pause();
      voice.detach();
    };
    void (async () => {
      const v = loadVoiceSettings();
      const res =
        v.narrator === "natural" && navigator.onLine
          ? await fetch("/api/voices/page", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                path,
                voice: v.voice,
                style: v.style,
                speed: v.speed,
              }),
            }).catch(() => null)
          : null;
      const page = (await res?.json().catch(() => null)) as {
        text?: string;
        audioUrl?: string | null;
      } | null;
      if (quiet) return;
      const played = page?.audioUrl
        ? await playUrl(page.audioUrl, audio)
        : false;
      if (!played && !quiet) void voice.speak(page?.text ?? introduce(path));
    })();
    const offs = [onMicStarting(hush), onStopAllAudio(hush)];
    addEventListener("keydown", hush);
    addEventListener("pointerdown", hush);
    return () => {
      hush();
      offs.forEach((off) => off());
      removeEventListener("keydown", hush);
      removeEventListener("pointerdown", hush);
    };
  }, [path, selfVoicing]);
  return null;
}
