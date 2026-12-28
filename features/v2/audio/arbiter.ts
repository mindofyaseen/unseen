"use client";

import { AudioArbiter, type Channel } from "@/core/v2/audio/arbiter";
import { onMicStarting, onStopAllAudio } from "@/components/lab/audioBus";

/**
 * The one arbiter of the page (Unseen 2.0, 1.11 and 2.3), joined to the site's audio bus: Stop all
 * sound ends every channel, and a microphone that the rest of the site starts ducks Unseen 2.0 sound
 * until it has had time to listen.
 */
export const arbiter = new AudioArbiter();

let joined = false;
export function joinAudioBus(): () => void {
  if (joined || typeof window === "undefined") return () => {};
  joined = true;
  let micTimer: ReturnType<typeof setTimeout> | null = null;
  let releaseMic: (() => void) | null = null;
  const offStop = onStopAllAudio(() => {
    releaseMic?.();
    releaseMic = null;
    arbiter.reset();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  });
  const offMic = onMicStarting(() => {
    releaseMic?.();
    releaseMic = arbiter.claim("mic");
    if (micTimer) clearTimeout(micTimer);
    // The site's voice button listens for at most about 8 seconds.
    micTimer = setTimeout(() => {
      releaseMic?.();
      releaseMic = null;
    }, 8000);
  });
  return () => {
    joined = false;
    offStop();
    offMic();
    if (micTimer) clearTimeout(micTimer);
    releaseMic?.();
  };
}

/** Run a sound on a channel only when the arbiter lets it start; the channel ends when it does. */
export async function onChannel<T>(channel: Channel, play: () => Promise<T>): Promise<T | null> {
  if (!arbiter.mayStart(channel)) return null;
  const release = arbiter.claim(channel);
  try {
    return await play();
  } finally {
    release();
  }
}
