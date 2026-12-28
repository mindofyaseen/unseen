"use client";

import { useRef, useState } from "react";
import { LEVELS, TOPICS } from "@unseen/curriculum";
import { keepPage } from "@/components/offline/device";
import { addressOf } from "@/components/offline/openable";
import { AUDIO_CACHE, loadTour, saveTour, tourKey } from "@/components/offline/tourCache";
import { NO_ROOM } from "@/components/offline/words";
import { useVoiceSettings } from "@/components/settings/voice";
import { levelToursSummary, saveLevelTours, type LevelTopic } from "@/core/v2/offline/levelTours";
import s from "../lab/v2.module.css";

interface Step {
  text: string;
  at?: [number, number] | null;
  audioUrl: string | null;
}

/**
 * Every tour of a level for offline in one step (Unseen 2.0). It uses the same tour cache as the tour
 * panel, so each saved tour also shows on the Offline page and plays in the Lab with no connection.
 */
export function LevelTours() {
  const settings = useVoiceSettings();
  const [level, setLevel] = useState<string>(LEVELS[0]!.id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [progress, setProgress] = useState("");
  const stop = useRef(false);
  const topics = TOPICS.filter((t) => t.level === level);
  const title = LEVELS.find((l) => l.id === level)?.title ?? level;
  const natural = settings.narrator === "natural";

  const run = async () => {
    if (typeof caches === "undefined") return setMsg("This browser cannot keep files for offline use.");
    stop.current = false;
    setBusy(true);
    setMsg(`Saving ${topics.length} tours of ${title} in the voice ${settings.voice}. This takes a while; you can stop at any time.`);
    const cache = await caches.open(AUDIO_CACHE);
    const keyOf = (t: LevelTopic) => tourKey({ kind: "topic", id: t.id }, settings.voice, settings.style, settings.speed);
    const results = await saveLevelTours(
      topics.map((t) => ({ id: t.id, title: t.title })),
      {
        has: async (t) => (await loadTour(cache, keyOf(t))) !== null,
        save: async (t) => {
          const source = { kind: "topic" as const, id: t.id };
          const res = await fetch("/api/tours", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ source, voice: settings.voice, style: settings.style, speed: settings.speed }),
          });
          const body = (await res.json().catch(() => null)) as { steps?: Step[] } | null;
          if (!res.ok || !body?.steps) throw new Error(res.status === 429 ? "The narrator's limit for this hour is reached." : "The narrator could not be reached.");
          if (!body.steps.some((st) => st.audioUrl)) return null;
          const doc = TOPICS.find((x) => x.id === t.id)!.doc;
          const tour = await saveTour(cache, keyOf(t), { title: t.title, href: addressOf(source), doc, source, voice: settings.voice }, body.steps, (u) => fetch(u));
          return { bytes: tour.bytes };
        },
        keepPage: (t) => keepPage(`/learn/${t.id}`),
        onProgress: (done, total, last) => setProgress(`${done} of ${total}: ${last.topic.title}, ${last.outcome === "saved" || last.outcome === "had" ? "saved" : last.outcome === "browser" ? "browser voice" : "not saved"}.`),
        stopped: () => stop.current,
      },
    ).catch((e: unknown) => {
      setMsg(e instanceof Error && /room/i.test(e.message) ? NO_ROOM : "Saving stopped because of an error.");
      return null;
    });
    if (results) setMsg(levelToursSummary(results, topics.length));
    setProgress("");
    setBusy(false);
  };

  return (
    <main id="main" className={s.page}>
      <h1>Offline tours of a level</h1>
      <p>Save the spoken tour of every lesson in a level, in your chosen natural voice, so each one plays with no connection. Lessons you already saved are skipped.</p>
      {!natural && <p>Your narrator is your screen reader or the browser voice, which already work offline. Choose a natural voice in Settings to save tours.</p>}
      <div className={s.row}>
        <label htmlFor="lt-level">Level</label>
        <select id="lt-level" value={level} onChange={(e) => setLevel(e.target.value)} disabled={busy}>
          {LEVELS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
      </div>
      <p>
        {topics.length} lessons. Voice: {settings.voice}.
      </p>
      <div className={s.row}>
        {!busy ? (
          <button type="button" onClick={() => void run()} disabled={!natural || topics.length === 0}>
            Save every tour of {title}
          </button>
        ) : (
          <button type="button" onClick={() => (stop.current = true)}>
            Stop after this tour
          </button>
        )}
      </div>
      <p aria-live="polite">{progress}</p>
      <p role="status">{msg}</p>
    </main>
  );
}
