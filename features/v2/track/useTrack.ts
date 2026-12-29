"use client";

import { useCallback, useEffect, useState } from "react";
import { NOTICE, answer, loadTrack, newTrack, nextQuestions, nextSession, questionById, saveTrack, type AnswerResult, type TrackQuestion, type TrackState } from "@/core/v2/cloud/track";

export const TRACK_KEY = "unseen.v2.track";
export const SESSION_SIZE = 5;

/** Reads the saved track. Missing or damaged data starts a fresh track. */
export function readStored(raw: string | null): TrackState {
  if (!raw) return newTrack();
  try {
    return loadTrack(raw);
  } catch {
    return newTrack();
  }
}

/** The words for one question: where it sits, the question, then the choices. */
export function questionLine(q: TrackQuestion, n: number, of: number): string {
  return `Question ${n} of ${of}. ${q.question} Choices: ${q.choices.join("; ")}.`;
}

export type Phase = "intro" | "question" | "revealed" | "done";

export function useTrack(storageKey: string = TRACK_KEY) {
  const [track, setTrack] = useState<TrackState>(newTrack);
  const [queue, setQueue] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("intro");
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [said, setSaid] = useState("");

  // The same words twice in a row are still announced: clear first, then say.
  const say = useCallback((text: string) => {
    setSaid("");
    requestAnimationFrame(() => setSaid(text));
  }, []);

  useEffect(() => {
    // Saved progress exists only in the browser, so it is read after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTrack(readStored(localStorage.getItem(storageKey)));
    say(NOTICE);
  }, [storageKey, say]);

  const keep = (next: TrackState) => {
    setTrack(next);
    try {
      localStorage.setItem(storageKey, saveTrack(next));
    } catch {
      // Storage may be full or blocked; the session still works for now.
    }
  };

  const current = queue[index] ? questionById(queue[index]!) : undefined;

  const ask = (ids: string[], i: number) => {
    const q = questionById(ids[i]!);
    if (q) say(questionLine(q, i + 1, ids.length));
  };

  const start = (from: TrackState = track) => {
    const ids = nextQuestions(from, SESSION_SIZE).map((q) => q.id);
    setQueue(ids);
    setIndex(0);
    setResult(null);
    if (ids.length === 0) {
      setPhase("done");
      say("Nothing is due this session. Start a new session to go on.");
      return;
    }
    setPhase("question");
    ask(ids, 0);
  };

  const guess = (choice: number | null) => {
    if (!current) return;
    if (choice === null) return say("Pick one of the choices first.");
    const r = answer(track, current.id, choice);
    keep(r.state);
    setResult(r);
    setPhase("revealed");
    say(r.say);
  };

  const next = () => {
    setResult(null);
    if (index + 1 >= queue.length) {
      setPhase("done");
      return say("Session done. Your progress is below.");
    }
    setIndex(index + 1);
    setPhase("question");
    ask(queue, index + 1);
  };

  const newSession = () => {
    const s = nextSession(track);
    keep(s);
    start(s);
  };

  return { track, queue, index, phase, current, result, said, say, start: () => start(), guess, next, newSession };
}
