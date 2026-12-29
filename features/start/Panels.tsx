"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AudioRenderer } from "@unseen/engine";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { parabola } from "@unseen/tactile-schema/fixtures";
import { DiagramLab } from "@/components/lab/DiagramLab";
import { saveVoiceSettings } from "@/components/settings/voice";
import s from "../v2/lab/v2.module.css";
import { headphoneAnswer } from "./steps";

type Say = (text: string) => void;

/** Step 1: one sentence on Unseen, then how it should speak. */
export function Welcome({ say }: { say: Say }) {
  const pick = (own: boolean) => {
    saveVoiceSettings(own ? { selfVoicing: false, narrator: "system" } : { selfVoicing: true });
    say(own ? "Unseen will leave the speaking to your own screen reader." : "Unseen will speak every page aloud.");
  };
  return (
    <>
      <p>Unseen lets you explore graphs, diagrams and science by sound, with your own keyboard and no special hardware.</p>
      <p>How should Unseen talk to you?</p>
      <div className={s.row}>
        <button type="button" onClick={() => pick(true)}>My own screen reader</button>
        <button type="button" onClick={() => pick(false)}>Unseen speaks</button>
      </div>
    </>
  );
}

/** Step 2: a left then right tone, then a yes or no question. */
export function Headphones({ say }: { say: Say }) {
  const audio = useRef<AudioRenderer | null>(null);
  const [asked, setAsked] = useState(false);
  useEffect(() => () => void audio.current?.close(), []);
  const play = async () => {
    audio.current ??= new AudioRenderer();
    try {
      await audio.current.headphoneCheck();
    } catch {
      say("Sound could not start on this device. Check the volume, then press Play again.");
      return;
    }
    setAsked(true);
    say("Did you hear left then right?");
  };
  return (
    <>
      <p>Put on headphones if you have them. Press Play to hear a tone on the left, then one on the right.</p>
      <div className={s.row}>
        <button type="button" onClick={play}>Play left then right</button>
      </div>
      {asked && (
        <fieldset className={s.row}>
          <legend>Did you hear left then right?</legend>
          <button type="button" onClick={() => say(headphoneAnswer(true))}>Yes</button>
          <button type="button" onClick={() => say(headphoneAnswer(false))}>No</button>
        </fieldset>
      )}
    </>
  );
}

/** Step 3: the parabola in the Lab. */
export function FirstGraph() {
  const doc = useMemo(() => assertTactileDoc(parabola), []);
  return (
    <>
      <p>Press Start, then arrow keys. Find the lowest point and press L to hear key points. Press Next when you are ready.</p>
      <div data-start-lab="">
        <DiagramLab doc={doc} source={null} embed={null} tools={["guide"]} />
      </div>
    </>
  );
}
