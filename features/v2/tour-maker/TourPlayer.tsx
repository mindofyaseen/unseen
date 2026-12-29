"use client";

import { useEffect, useRef, useState } from "react";
import { presetById } from "@unseen/engine";
import { DiagramLab } from "@/components/lab/DiagramLab";
import { sayAt, stopLines, type StudentTour } from "@/core/v2/share/studentTour";
import s from "../lab/v2.module.css";

/**
 * Plays a student tour stop by stop. The Lab is opened again at each stop so its point rests there,
 * and the stop's note is said in the page's live region. With no matching diagram it says the coordinates.
 */
export function TourPlayer({ tour, say, onLeave }: { tour: StudentTour; say: (text: string) => void; onLeave: () => void }) {
  const [i, setI] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const doc = presetById(tour.docId)?.doc;
  const stop = tour.stops[i]!;
  const last = tour.stops.length - 1;

  useEffect(() => {
    say(stopLines(tour, i, !doc).join(" "));
  }, [tour, i, doc, say]);

  const go = (n: number) => {
    setI(n);
    heading.current?.focus();
  };

  return (
    <section aria-labelledby="tour-play" className={s.panel}>
      <h2 id="tour-play" ref={heading} tabIndex={-1}>
        {tour.title}: stop {i + 1} of {tour.stops.length}
      </h2>
      <p>{doc ? `Diagram: ${doc.meta.title}.` : "This tour is for a diagram Unseen does not have, so you hear where each stop is."}</p>
      <p>
        At {sayAt(stop.at)}. {stop.note}
      </p>
      <div className={s.row}>
        <button onClick={() => go(i - 1)} disabled={i === 0}>
          Previous stop
        </button>
        <button onClick={() => go(i + 1)} disabled={i === last}>
          Next stop
        </button>
        <button onClick={() => say(stopLines(tour, i, !doc).join(" "))}>Say this stop again</button>
        <button onClick={onLeave}>Make my own tour</button>
      </div>
      {doc && <DiagramLab key={`${tour.docId}-${i}`} doc={doc} source={null} embed={null} startAt={stop.at} tools={["guide"]} />}
    </section>
  );
}
