"use client";

/**
 * Audio priority (design plan, "Audio priority"): one place for the moments that must reach every
 * sound in the Lab. A microphone starting pauses the tour and app speech; Stop all sound silences
 * the trace, the guide, the tour and speech without leaving the page. Window events, so panels
 * stay independent of each other.
 */
const STOP = "unseen:stop-audio";
const MIC = "unseen:mic";

/** Silence every app sound now. */
export function stopAllAudio(): void {
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  dispatchEvent(new Event(STOP));
}

/** A microphone is starting: anything that talks should pause and offer Resume. */
export function micStarting(): void {
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  dispatchEvent(new Event(MIC));
}

export function onStopAllAudio(fn: () => void): () => void {
  addEventListener(STOP, fn);
  return () => removeEventListener(STOP, fn);
}

export function onMicStarting(fn: () => void): () => void {
  addEventListener(MIC, fn);
  return () => removeEventListener(MIC, fn);
}
