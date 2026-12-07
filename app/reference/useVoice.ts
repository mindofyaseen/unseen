"use client";
import { useRef } from "react";
import { AudioRenderer, Haptics, SpeechBridge } from "@unseen/engine";

/** Shared audio, speech and haptics for the reference pages. Live regions are rendered by <LiveRegions>. */
export function useVoice() {
  const politeRef = useRef<HTMLDivElement>(null);
  const assertiveRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<AudioRenderer | null>(null);
  const speechRef = useRef<SpeechBridge | null>(null);
  const hapticsRef = useRef<Haptics | null>(null);

  const audio = () => (audioRef.current ??= new AudioRenderer());
  const speech = (voice = true) => {
    const s = (speechRef.current ??= new SpeechBridge({ mode: voice ? "voice" : "screen-reader", politeRegion: politeRef.current, assertiveRegion: assertiveRef.current }));
    s.setMode(voice ? "voice" : "screen-reader");
    return s;
  };
  const haptics = () => (hapticsRef.current ??= new Haptics());
  return { politeRef, assertiveRef, audio, speech, haptics };
}
