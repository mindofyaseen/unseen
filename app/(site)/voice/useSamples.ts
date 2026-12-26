"use client";

import { useEffect, useRef, useState } from "react";
import {
  onMicStarting,
  onStopAllAudio,
  stopAllAudio,
} from "@/components/lab/audioBus";
import { playUrl } from "@/components/settings/voice";
import { SamplePlayer, type Sample } from "./samples";

/** Read a sentence with the device's own voice: false when it was cut off or there is no voice. */
function deviceReads(
  text: string,
  lang: string,
  voice: SpeechSynthesisVoice | null,
): Promise<boolean> {
  if (typeof speechSynthesis === "undefined") return Promise.resolve(false);
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    if (voice) u.voice = voice;
    u.onend = () => done(true);
    u.onerror = () => done(false);
    // Some browsers never say that they finished.
    setTimeout(() => done(true), 1000 + text.length * 130);
    speechSynthesis.speak(u);
  });
}

/** The page's one sample. Stop all sound and a microphone end it, and so does leaving the page. */
export function useSamples() {
  const [sample, setSample] = useState<Sample | null>(null);
  const player = useRef<SamplePlayer | null>(null);
  useEffect(() => {
    const audio = new Audio();
    const samples = new SamplePlayer({
      play: (url) => playUrl(url, audio),
      speak: deviceReads,
      silence: () => {
        audio.pause();
        if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
      },
      show: setSample,
    });
    player.current = samples;
    const stop = () => samples.stop();
    const offs = [onStopAllAudio(stop), onMicStarting(stop)];
    return () => {
      offs.forEach((off) => off());
      stop();
    };
  }, []);

  return {
    sample,
    stop: () => player.current?.stop(),
    /** Start a sample in place of any other sound of the site. */
    start: (begin: (samples: SamplePlayer) => Promise<void>) => {
      stopAllAudio();
      if (player.current) void begin(player.current);
    },
  };
}
