"use client";

import { useEffect, useRef, useState } from "react";
import { markStory, STORIES, type StoryLine } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import type { PanelProps } from "./useCloud";

/** Two different English voices when the browser has them: one for the narrator, one for the student. */
function voiceFor(line: StoryLine): SpeechSynthesisVoice | undefined {
  if (typeof window === "undefined" || !window.speechSynthesis) return undefined;
  const en = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  return line.speaker === "narrator" ? en[0] : (en[1] ?? en[0]);
}

/** Speaks one line and calls done when it ends. Without speech, waits about as long as reading it. */
function speakLine(line: StoryLine, done: () => void): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    const t = window.setTimeout(done, Math.min(6000, 400 + line.text.length * 45));
    return () => window.clearTimeout(t);
  }
  const u = new SpeechSynthesisUtterance(line.text);
  const v = voiceFor(line);
  if (v) u.voice = v;
  let live = true;
  u.onend = () => live && done();
  synth.cancel();
  synth.speak(u);
  return () => {
    live = false;
    synth.cancel();
  };
}

/** Level 0: short spoken stories about the cloud, each ending with a guess and then the answer. */
export function StoryPlayer({ say, progress, setProgress }: PanelProps) {
  const [pick, setPick] = useState(0);
  const story = STORIES[pick]!;
  const [heard, setHeard] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [guess, setGuess] = useState("");
  const [revealed, setRevealed] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const item = story.prediction.item;
  const options = item.kind === "choice" ? item.options : [];
  const finished = heard >= story.lines.length;

  const halt = () => {
    stop.current?.();
    stop.current = null;
  };
  useEffect(() => halt, []);

  /** Plays line i. When auto is true the next line follows on its own. */
  const play = (i: number, auto: boolean) => {
    const line = story.lines[i];
    if (!line) return setPlaying(false);
    halt();
    const who = line.speaker === "narrator" ? "Narrator" : "Student";
    say(`${who}: ${line.text}`);
    setHeard((h) => Math.max(h, i + 1));
    stop.current = speakLine(line, () => {
      stop.current = null;
      if (auto && i + 1 < story.lines.length) play(i + 1, true);
      else {
        setPlaying(false);
        if (i + 1 >= story.lines.length) say(story.prediction.question);
      }
    });
  };

  const choose = (i: number) => {
    halt();
    setPick(i);
    setHeard(0);
    setPlaying(false);
    setGuess("");
    setRevealed(false);
    say(`${STORIES[i]!.title}. Press Play to listen.`);
  };

  const reveal = () => {
    if (!guess) return say("Choose an answer first.");
    setRevealed(true);
    const right = item.kind === "choice" && guess === item.truth;
    say(`${right ? "You guessed right." : "Not quite."} ${story.prediction.reveal}`);
    setProgress(markStory(progress, story.id));
  };

  const done = STORIES.filter((x) => progress.storiesHeard.includes(x.id)).length;
  return (
    <div>
      <h2>Level 0: What is the Cloud?</h2>
      <p className={s.hint}>
        {done} of {STORIES.length} stories heard. Hear them all to open level 1.
      </p>
      <label htmlFor="cloud-story">Story</label>
      <select id="cloud-story" className={s.field} value={pick} onChange={(e) => choose(Number(e.target.value))}>
        {STORIES.map((x, i) => (
          <option key={x.id} value={i}>
            {x.title}
            {progress.storiesHeard.includes(x.id) ? ", heard" : ""}
          </option>
        ))}
      </select>
      <ul className={s.buttons} aria-label="Story controls">
        <li>
          {playing ? (
            <button type="button" onClick={() => (halt(), setPlaying(false), say("Paused."))}>Pause</button>
          ) : (
            <button type="button" onClick={() => (setPlaying(true), play(finished ? 0 : heard, true))}>Play</button>
          )}
        </li>
        <li>
          <button type="button" onClick={() => (finished ? say("That was the last line.") : play(heard, false))}>Next line</button>
        </li>
        <li>
          <button type="button" onClick={() => (heard ? play(heard - 1, false) : say("Nothing heard yet. Press Play."))}>Repeat</button>
        </li>
      </ul>
      <h3 id="cloud-transcript">Transcript</h3>
      <ol aria-labelledby="cloud-transcript">
        {story.lines.slice(0, heard).map((l, i) => (
          <li key={i}>
            {l.speaker === "narrator" ? "Narrator" : "Student"}: {l.text}
          </li>
        ))}
      </ol>
      {finished && (
        <fieldset>
          <legend>{story.prediction.question}</legend>
          {options.map((o) => (
            <div key={o} className={s.row}>
              <input type="radio" id={`guess-${pick}-${options.indexOf(o)}`} name="cloud-guess" value={o} checked={guess === o} disabled={revealed} onChange={() => setGuess(o)} />
              <label htmlFor={`guess-${pick}-${options.indexOf(o)}`}>{o}</label>
            </div>
          ))}
          <button type="button" onClick={reveal} disabled={revealed}>Check my guess</button>
          {revealed && <p>{story.prediction.reveal}</p>}
        </fieldset>
      )}
    </div>
  );
}
