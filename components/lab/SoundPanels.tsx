"use client";

import { useEffect, useRef, useState } from "react";
import {
  SOUND_LIBRARY,
  applySoundChange,
  describeSoundProfile,
  soundDuration,
  sonifyFor,
  sweepSeconds,
  type SoundChange,
  type SoundId,
  type SoundProfile,
  type SoundSpec,
  type SoundStyle,
} from "@unseen/engine";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { onStopAllAudio } from "./audioBus";
import type { LabEngine } from "./engine";
import s from "./lab.module.css";

const GROUPS: { id: SoundSpec["group"]; title: string }[] = [
  { id: "explore", title: "While exploring" },
  { id: "landmarks", title: "Key points" },
  { id: "feedback", title: "Feedback" },
  { id: "challenge", title: "Listening game" },
  { id: "class", title: "Live class, homework and help" },
];

/**
 * The sound guide (PLAN 5b): the 5 second guide names each meaning, then plays it, with the words
 * shown as a caption; Stop ends it between any two sounds. Every sound has its own button with its
 * meaning beside it.
 */
export function SoundGuide({ engine }: { engine: LabEngine }) {
  const [caption, setCaption] = useState<string | null>(null);
  const [playing, setPlaying] = useState<SoundId | null>(null);
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );
  useEffect(
    () =>
      onStopAllAudio(() => {
        run.current++;
        setCaption(null);
      }),
    [],
  );

  async function guide() {
    const me = ++run.current;
    const audio = engine.sound();
    await audio.start();
    for (const step of audio.legendSteps()) {
      if (run.current !== me) return;
      setCaption(step.say);
      await engine.speak(step.say);
      if (run.current !== me) return;
      await step.play();
    }
    if (run.current === me) setCaption(null);
  }

  function stop() {
    run.current++;
    engine.sound().silence();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    setCaption(null);
  }

  async function one(id: SoundId) {
    const audio = engine.sound();
    await audio.start();
    audio.play(id);
    setPlaying(id);
    setTimeout(
      () => setPlaying((p) => (p === id ? null : p)),
      soundDuration(id) * 1000 + 120,
    );
  }

  const entries = Object.entries(SOUND_LIBRARY) as [SoundId, SoundSpec][];
  return (
    <div className={s.toolContent}>
      <p className={s.row}>
        {caption === null ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void guide()}
          >
            <Icon name="play" />
            Play the 5 second sound guide
          </button>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={stop}>
            <Icon name="stop" />
            Stop the sound guide
          </button>
        )}
      </p>
      {caption && (
        <p className={s.caption} aria-hidden="true">
          {caption}
        </p>
      )}
      {GROUPS.map((g) => (
        <details key={g.id} className={s.details}>
          <summary>{g.title}</summary>
          <ul className={s.soundList}>
            {entries
              .filter(([, spec]) => spec.group === g.id)
              .map(([id, spec]) => (
                <li key={id}>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={() => void one(id)}
                    aria-describedby={`sound-${id}`}
                    disabled={playing === id}
                  >
                    {playing === id ? `Playing ${spec.label}` : spec.label}
                  </button>
                  <span id={`sound-${id}`} className={s.meaning}>
                    {spec.meaning}
                  </span>
                </li>
              ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

const CHANGES: { id: SoundChange; label: string }[] = [
  { id: "lowerPitch", label: "Lower" },
  { id: "higherPitch", label: "Higher" },
  { id: "narrowerRange", label: "Narrower range" },
  { id: "widerRange", label: "Wider range" },
  { id: "mono", label: "Mono" },
  { id: "stereo", label: "Stereo" },
  { id: "slowerSweep", label: "Slower sweep" },
  { id: "fasterSweep", label: "Faster sweep" },
  { id: "resetSound", label: "Reset" },
];

interface FeelProps {
  engine: LabEngine;
  style: SoundStyle;
  onStyle: (style: SoundStyle) => void;
  haptics: boolean;
  onHaptics: (on: boolean) => void;
  voice: boolean;
  onVoice: (on: boolean) => void;
  profile: SoundProfile;
  onProfile: (profile: SoundProfile) => void;
}

/**
 * Sound and feel (PLAN 5b): Musical or Precise, haptics, the built-in voice and the sound profile.
 * Every change applies at once and says the new profile in words; Try my sound plays only on request.
 */
export function SoundFeel({
  engine,
  style,
  onStyle,
  haptics,
  onHaptics,
  voice,
  onVoice,
  profile,
  onProfile,
}: FeelProps) {
  const [canVibrate, setCanVibrate] = useState(false);
  useEffect(() => {
    // Known only in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanVibrate(engine.hapticsAvailable);
  }, [engine]);

  async function tryIt() {
    const audio = engine.sound(style);
    await audio.start();
    const c = sonifyFor(profile);
    await audio.sweep(
      c.lowHz,
      c.highHz,
      -c.panWidth,
      c.panWidth,
      sweepSeconds(1.6, profile),
    );
  }

  return (
    <div className={s.toolContent}>
      <fieldset className={s.choice}>
        <legend>Style</legend>
        {(["musical", "precise"] as const).map((v) => (
          <label key={v} className={s.option}>
            <input
              type="radio"
              name="sound-style"
              value={v}
              checked={style === v}
              onChange={() => onStyle(v)}
            />
            <span>
              {v === "musical"
                ? "Musical: stepped notes"
                : "Precise: every small change"}
            </span>
          </label>
        ))}
      </fieldset>
      <p className={s.row}>
        <Switch
          label="Speak aloud"
          icon="sound"
          on={voice}
          onChange={onVoice}
        />
        {canVibrate && (
          <Switch
            label="Vibration"
            icon="where"
            on={haptics}
            onChange={onHaptics}
          />
        )}
      </p>
      <p className={s.profile}>{describeSoundProfile(profile)}</p>
      <div className={s.changes} role="group" aria-label="Change the sound">
        {CHANGES.map((c) => (
          <button
            key={c.id}
            type="button"
            className="btn btn-secondary"
            onClick={() => onProfile(applySoundChange(profile, c.id))}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className={s.row}>
        <button type="button" className="btn-link" onClick={() => void tryIt()}>
          <Icon name="sound" />
          Try my sound
        </button>
      </p>
    </div>
  );
}
