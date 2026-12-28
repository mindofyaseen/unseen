"use client";

import { useState } from "react";
import { LEVELS, SUBJECTS, TOPICS } from "@unseen/curriculum";
import { teacherKit } from "@/core/v2/kit/kit";
import s from "../lab/v2.module.css";

/** The teacher kit (Unseen 2.0, 4.2): choose a level and a subject, get one ZIP of touch files. */
export function KitBuilder() {
  const [level, setLevel] = useState<string>(LEVELS[0]!.id);
  const [subject, setSubject] = useState<string>("math");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const topics = TOPICS.filter((t) => t.level === level && t.subject === subject);
  const make = () => {
    setBusy(true);
    setMsg(`Making the kit for ${topics.length} topics.`);
    setTimeout(() => {
      const k = teacherKit(topics, `Unseen teacher kit: ${level}, ${subject}`);
      const url = URL.createObjectURL(new Blob([k.bytes as BlobPart], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `unseen-kit-${level}-${subject}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setMsg(`Kit downloaded: ${k.included.length} topics.${k.skipped.length ? ` ${k.skipped.length} left out because they failed a check.` : " Every 3D file is watertight."}`);
      setBusy(false);
    }, 30);
  };
  return (
    <main id="main" className={s.page}>
      <h1>Teacher kit</h1>
      <p>One ZIP with, for each topic: a 3D print, swell paper, a slate guide, a glue stencil and the explanation in English and Urdu. Made on this device.</p>
      <div className={s.row}>
        <label htmlFor="kit-level">Level</label>
        <select id="kit-level" value={level} onChange={(e) => setLevel(e.target.value)}>
          {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
        <label htmlFor="kit-subject">Subject</label>
        <select id="kit-subject" value={subject} onChange={(e) => setSubject(e.target.value)}>
          {SUBJECTS.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
        </select>
        <button type="button" onClick={make} disabled={busy || !topics.length}>Make the kit ({topics.length} topics)</button>
      </div>
      <p role="status">{msg}</p>
    </main>
  );
}
