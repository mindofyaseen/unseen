"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { layoutTactile } from "@unseen/braille";
import { AudioRenderer, Explorer, SpeechBridge, pathTones, sonifyFor, sweepSeconds } from "@unseen/engine";
import { pageToStl } from "@unseen/relief";
import type { TactileDoc } from "@unseen/tactile-schema";
import { loadSoundProfile } from "@/app/_preview/soundProfile";

/**
 * "Hear it in 60 seconds" (ADR-043): three steps any visitor can do with no account. Hear a
 * parabola as one sweep, try the blindfold challenge, and download the 3D printable relief.
 * `onStep` tells the page which station to show; everything is also said in words.
 */
export default function JudgeTour({ doc, onStep }: { doc: TactileDoc; onStep: (station: number) => void }) {
  const [status, setStatus] = useState("");
  const [playing, setPlaying] = useState(false);
  const audio = useRef<AudioRenderer | null>(null);
  const speech = useRef<SpeechBridge | null>(null);
  const polite = useRef<HTMLDivElement>(null);

  async function hear() {
    onStep(0);
    setPlaying(true);
    try {
      const a = (audio.current ??= new AudioRenderer());
      const sp = (speech.current ??= new SpeechBridge({ mode: "screen-reader", politeRegion: polite.current }));
      const profile = loadSoundProfile();
      const s = new Explorer(doc).sampleCurve(120);
      if (!s) return;
      const { min, max } = doc.space.x;
      const points = s.ys.map((y, i) => [min + ((max - min) * i) / 119, y] as [number, number]);
      await sp.speak("High pitch is high on the graph. Left ear is left. Here is the parabola.", "polite");
      await a.playPath(pathTones(points, doc.space, sonifyFor(profile)), sweepSeconds(3, profile));
      setStatus("You heard it: the pitch falls to the lowest point, the vertex, then rises again. That is the shape of a parabola.");
    } finally {
      setPlaying(false);
    }
  }

  function download() {
    onStep(2);
    const relief = pageToStl(layoutTactile(doc, { paper: "print-small", printText: false }).graphic);
    const url = URL.createObjectURL(new Blob([relief.bytes], { type: "model/stl" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `unseen-${doc.id}.stl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    const [w, h] = relief.sizeMm;
    setStatus(`Downloaded unseen-${doc.id}.stl: a ${Math.round(w)} by ${Math.round(h)} millimetre relief with Braille labels, ready for any 3D printer.`);
  }

  return (
    <section id="tour" className="tour" aria-labelledby="tour-title" tabIndex={-1}>
      <div ref={polite} aria-live="polite" className="sr-only" />
      <div className="tour-head">
        <p className="eyebrow">
          <span aria-hidden="true">[06]</span> For judges and first visitors
        </p>
        <h2 id="tour-title" className="display-2">
          Hear it in 60 seconds
        </h2>
        <p className="tour-lede">No account, no download to install. Headphones help.</p>
      </div>
      <ol className="tour-steps">
        <li>
          <p className="tour-index" aria-hidden="true">
            01
          </p>
          <h3>Hear a graph</h3>
          <p>A parabola played as sound in three seconds.</p>
          <button type="button" className="btn btn-primary" data-magnetic onClick={hear} disabled={playing} onFocus={() => onStep(0)}>
            {playing ? "Playing" : "Play the parabola"}
          </button>
        </li>
        <li>
          <p className="tour-index" aria-hidden="true">
            02
          </p>
          <h3>Find the top by ear</h3>
          <p>The blindfold challenge: a black screen, a curve you can only hear, and a score out of 100.</p>
          <Link href="/reference/challenge" className="btn btn-ghost" data-magnetic onFocus={() => onStep(0)}>
            Take the challenge
          </Link>
        </li>
        <li>
          <p className="tour-index" aria-hidden="true">
            03
          </p>
          <h3>Hold it in your hands</h3>
          <p>The same graph as a 3D printable relief with Braille labels.</p>
          <button type="button" className="btn btn-ghost" data-magnetic onClick={download} onFocus={() => onStep(2)}>
            Download the relief (STL)
          </button>
        </li>
      </ol>
      <p role="status" className="tour-status">
        {status}
      </p>
    </section>
  );
}
