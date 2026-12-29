"use client";

import { useState } from "react";
import type { Preset } from "@unseen/engine";
import { DiagramLab } from "@/components/lab/DiagramLab";
import { MAX_NOTE, MAX_STOPS, StudentTourSchema, sayAt, tourLink, type TourStop } from "@/core/v2/share/studentTour";
import s from "../lab/v2.module.css";

const round = (n: number) => Math.round(n * 100) / 100;

/** Builds a tour: pick a diagram, explore it, add stops with notes, then copy the link. */
export function TourForm({ presets, say }: { presets: Preset[]; say: (text: string) => void }) {
  const [docId, setDocId] = useState(presets[0]!.doc.id);
  const doc = presets.find((p) => p.doc.id === docId)!.doc;
  const [title, setTitle] = useState("My tour");
  const [x, setX] = useState("0");
  const [y, setY] = useState("0");
  const [note, setNote] = useState("");
  const [stops, setStops] = useState<TourStop[]>([]);
  const [link, setLink] = useState("");

  const pick = (id: string) => {
    setDocId(id);
    setStops([]);
    setLink("");
    say("Diagram changed. Your stops were cleared.");
  };

  const add = () => {
    const at: [number, number] = [Number(x), Number(y)];
    if (x.trim() === "" || y.trim() === "" || !at.every(Number.isFinite)) return say("Type two numbers for x and y.");
    if (!note.trim()) return say("Write a note for this stop first.");
    if (stops.length >= MAX_STOPS) return say(`A tour has at most ${MAX_STOPS} stops.`);
    setStops([...stops, { at, note: note.trim() }]);
    setNote("");
    setLink("");
    say(`Stop ${stops.length + 1} added at ${sayAt(at)}.`);
  };

  const remove = (i: number) => {
    setStops(stops.filter((_, k) => k !== i));
    setLink("");
    say(`Stop ${i + 1} removed.`);
  };

  const copy = async () => {
    const parsed = StudentTourSchema.safeParse({ docId, title, stops });
    if (!parsed.success) return say(parsed.error.issues[0]?.message ?? "This tour is not ready yet.");
    let made: string;
    try {
      made = tourLink(location.origin, location.pathname, parsed.data);
    } catch (e) {
      return say(e instanceof Error ? e.message : "This tour is too long for a link.");
    }
    setLink(made);
    try {
      await navigator.clipboard.writeText(made);
      say("Tour link copied. It is also in the Tour link field.");
    } catch {
      say("Could not copy. The link is in the Tour link field.");
    }
  };

  return (
    <section aria-labelledby="tour-make" className={s.panel}>
      <h2 id="tour-make">Make a tour</h2>
      <div className={s.row}>
        <label htmlFor="tour-doc">Diagram</label>
        <select id="tour-doc" value={docId} onChange={(e) => pick(e.target.value)}>
          {presets.map((p) => (
            <option key={p.doc.id} value={p.doc.id}>
              {p.doc.meta.title}
            </option>
          ))}
        </select>
      </div>
      <div className={s.row}>
        <label htmlFor="tour-title">Tour title</label>
        <input id="tour-title" type="text" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <DiagramLab key={docId} doc={doc} source={null} embed={null} tools={["guide"]} onPoint={([px, py]) => (setX(String(round(px))), setY(String(round(py))))} />
      <TourStops stops={stops} remove={remove} />
      <h3>New stop</h3>
      <p className={s.hint}>When you stop exploring, x and y fill in with where the point rests. You can also type them.</p>
      <div className={s.row}>
        <label htmlFor="tour-x">x</label>
        <input id="tour-x" type="number" step="any" value={x} onChange={(e) => setX(e.target.value)} />
        <label htmlFor="tour-y">y</label>
        <input id="tour-y" type="number" step="any" value={y} onChange={(e) => setY(e.target.value)} />
      </div>
      <div className={s.row}>
        <label htmlFor="tour-note">Note</label>
        <input id="tour-note" type="text" value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} />
        <button onClick={add}>Add a stop here</button>
      </div>
      <div className={s.row}>
        <button onClick={copy}>Copy my tour link</button>
      </div>
      {link && (
        <div className={s.row}>
          <label htmlFor="tour-link">Tour link</label>
          <input id="tour-link" type="text" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <a href={link}>Play this tour</a>
        </div>
      )}
    </section>
  );
}

function TourStops({ stops, remove }: { stops: TourStop[]; remove: (i: number) => void }) {
  if (stops.length === 0) return <p>No stops yet.</p>;
  return (
    <ol aria-label="Stops">
      {stops.map((st, i) => (
        <li key={`${i}-${st.note}`} className={s.row}>
          <span>
            At {sayAt(st.at)}: {st.note}
          </span>
          <button onClick={() => remove(i)} aria-label={`Remove stop ${i + 1}`}>
            Remove
          </button>
        </li>
      ))}
    </ol>
  );
}
