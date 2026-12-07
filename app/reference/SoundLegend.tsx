"use client";

import { useRef, useState } from "react";
import { SOUND_LIBRARY, type AudioRenderer, type SoundId, type SoundSpec } from "@unseen/engine";

/**
 * Reference sound legend (F02): a 5 second guided tour plus every sound in the library as a button
 * that plays it and says what it means. The frontend team restyles this; the behaviour is the contract.
 */

const GROUPS: { id: SoundSpec["group"]; title: string }[] = [
  { id: "explore", title: "While exploring" },
  { id: "landmarks", title: "Important points" },
  { id: "feedback", title: "Feedback" },
  { id: "challenge", title: "Blindfold Challenge" },
  { id: "class", title: "Live class, homework and AI" },
];

export default function SoundLegend({ getAudio, speak }: { getAudio: () => AudioRenderer; speak: (text: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const liveRef = useRef<HTMLParagraphElement>(null);

  async function quickGuide() {
    setBusy(true);
    try {
      await getAudio().playLegend(speak);
    } finally {
      setBusy(false);
    }
  }

  async function playOne(id: SoundId) {
    const audio = getAudio();
    await audio.start();
    audio.play(id);
    setSaid(`${SOUND_LIBRARY[id].label}: ${SOUND_LIBRARY[id].meaning}`);
  }

  const entries = Object.entries(SOUND_LIBRARY) as [SoundId, SoundSpec][];

  return (
    <section aria-labelledby="legend-heading">
      <h2 id="legend-heading">What the sounds mean</h2>
      <p>
        <button type="button" onClick={() => void quickGuide()} disabled={busy} aria-disabled={busy}>
          {busy ? "Playing the sound guide" : "Play the 5 second sound guide"}
        </button>
      </p>
      <p ref={liveRef} role="status" aria-live="polite">
        {said}
      </p>
      {GROUPS.map((g) => (
        <details key={g.id}>
          <summary>{g.title}</summary>
          <ul>
            {entries
              .filter(([, spec]) => spec.group === g.id)
              .map(([id, spec]) => (
                <li key={id}>
                  <button type="button" onClick={() => void playOne(id)} aria-label={`Play ${spec.label}. ${spec.meaning}`}>
                    {spec.label}
                  </button>{" "}
                  {spec.meaning}
                </li>
              ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
