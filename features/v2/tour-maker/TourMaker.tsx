"use client";

import { useCallback, useEffect, useState } from "react";
import { presets } from "@unseen/engine";
import { readTourHash, type StudentTour, type TourRead } from "@/core/v2/share/studentTour";
import s from "../lab/v2.module.css";
import { TourForm } from "./TourForm";
import { TourPlayer } from "./TourPlayer";

/** Student made tours: build a short guided tour of a built in diagram, share it as a link, play one. */
export function TourMaker() {
  const [said, setSaid] = useState("");
  const [read, setRead] = useState<TourRead | null>(null);

  // The same words twice in a row are still announced: clear first, then say.
  const say = useCallback((text: string) => {
    setSaid("");
    requestAnimationFrame(() => setSaid(text));
  }, []);

  useEffect(() => {
    const onHash = () => setRead(readTourHash(location.hash));
    onHash();
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const leave = () => {
    history.replaceState(null, "", location.pathname);
    setRead(null);
  };
  const tour: StudentTour | null = read?.ok ? read.tour : null;

  return (
    <main id="main" className={s.page}>
      <h1>Tour maker</h1>
      <p>Explore a diagram, stop where something matters and write a short note. Share the link so a friend or your teacher hears your tour.</p>
      {read && !read.ok && <p role="alert">{read.problem} You can still make a new tour below.</p>}
      {tour ? <TourPlayer tour={tour} say={say} onLeave={leave} /> : <TourForm presets={presets()} say={say} />}
      <p aria-live="polite" role="status" className={s.sr}>
        {said}
      </p>
    </main>
  );
}
