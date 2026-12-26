"use client";

import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import {
  AudioRenderer,
  curvePoints,
  pathTones,
  sonifyFor,
  sweepSeconds,
} from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { onStopAllAudio, stopAllAudio } from "@/components/lab/audioBus";
import { DiagramLab } from "@/components/lab/DiagramLab";
import { useSharedDoc } from "@/components/lab/sharedDoc";
import { loadSoundProfile } from "@/components/settings/sound";
import { Icon } from "@/components/ui/Icon";
import { MathText } from "@/components/ui/MathText";
import { reducedMotion } from "@/components/ui/motion";
import e from "./embed.module.css";

/**
 * "Hear this diagram" (design plan, "19 Embed player"): the diagram's title, one line, Play the whole
 * curve and the Lab itself (Explore with the keyboard, Stop exploring in the same place, the step
 * buttons), with only the sound guide among the tools: no tour or tutor (no network), no sound
 * settings (nothing stored). No sound on load. When exploring stops, the keys go back to the host.
 */
export function EmbedClient({
  doc: server,
  full,
  asked,
}: {
  /** A built-in example or a lesson's diagram, resolved by the server; a shared one is in the link. */
  doc: TactileDoc | null;
  full: string;
  /** Whether the link named an example, which may no longer exist. */
  asked: boolean;
}) {
  const shared = useSharedDoc();
  const [playing, setPlaying] = useState(false);
  /** Where the sound of the whole curve is: the point goes with it (PLAN 5b, "The whole curve"). */
  const [heard, setHeard] = useState<[number, number] | null>(null);
  const [blocked, setBlocked] = useState(false);
  const audio = useRef<AudioRenderer | null>(null);
  const play = useRef<HTMLButtonElement>(null);

  const stop = () => audio.current?.silence();
  useEffect(() => onStopAllAudio(stop), []);
  useEffect(() => () => void audio.current?.close(), []);

  const doc = shared ? ("doc" in shared ? shared.doc : null) : server;
  const curve = doc ? curvePoints(doc) : [];

  /** The whole curve from left to right, at the speed the learner hears curves everywhere else. */
  async function playCurve() {
    if (!doc) return;
    if (playing) return stop();
    // One sound at a time: whatever the diagram was playing ends first.
    stopAllAudio();
    audio.current ??= new AudioRenderer();
    const profile = loadSoundProfile();
    const still = reducedMotion();
    setBlocked(false);
    setPlaying(true);
    await audio.current
      .playPath(
        pathTones(curve, doc.space, sonifyFor(profile)),
        sweepSeconds(2.5, profile),
        "sine",
        (along) => {
          const p = curve[Math.round(along * (curve.length - 1))];
          if (p && !still) setHeard([p[0], p[1]]);
        },
      )
      .catch(() => setBlocked(true));
    setHeard(null);
    setPlaying(false);
  }
  /** A key or a tap anywhere else is the learner taking over: the curve makes way at once. */
  const takeOver = (ev: SyntheticEvent) => {
    if (playing && !play.current?.contains(ev.target as Node)) stop();
  };

  return (
    <main
      id="main"
      className={e.main}
      onKeyDownCapture={takeOver}
      onPointerDownCapture={takeOver}
    >
      <a className="skip-link" href="#lab-instrument">
        Skip to the diagram controls
      </a>
      {!doc ? (
        shared === undefined ? (
          <p role="status">Loading the diagram.</p>
        ) : (
          <div className={e.head}>
            <h1 className={e.title}>Hear this diagram</h1>
            <p role="alert">
              {shared && "error" in shared
                ? shared.error
                : asked
                  ? "This example is not available here any more."
                  : "This link has no diagram in it."}
            </p>
            <p>
              <a href="/explore" target="_blank" rel="noopener noreferrer">
                Open the examples on Unseen (new tab)
              </a>
            </p>
          </div>
        )
      ) : (
        <>
          <div className={e.head}>
            <h1 className={e.title}>
              <MathText text={doc.meta.title} />
            </h1>
            {doc.narration?.summary && (
              <p className={e.lede}>{doc.narration.summary}</p>
            )}
            {curve.length > 1 && (
              <p>
                <button
                  ref={play}
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void playCurve()}
                >
                  <Icon name={playing ? "stop" : "play"} />
                  {playing ? "Stop the curve" : "Play the whole curve"}
                </button>
              </p>
            )}
            {blocked && (
              <p role="status">
                Sound could not start on this device. Check the volume, then try
                again.
              </p>
            )}
          </div>
          <DiagramLab
            key={doc.id}
            doc={doc}
            source={null}
            embed={null}
            tools={["guide"]}
            sweepAt={heard}
          />
          <p className={e.foot}>
            <a
              href={shared && "doc" in shared ? `/explore${shared.hash}` : full}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open full version on Unseen (new tab)
            </a>
            . Nothing about this diagram or you is stored.
          </p>
        </>
      )}
    </main>
  );
}
