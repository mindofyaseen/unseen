"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { isLite, setLite, subscribeLite } from "../lite";
import s from "../lab/v2.module.css";

const STOPS = [
  { href: "/v2/lab?preset=fixture-parabola", title: "Hear a graph in layers", say: "Press Start, then 1, 2 and 3 to add detail. O gives an overview, P pings by sonar, S plays the curve as music." },
  { href: "/challenge", title: "Blindfold challenge", say: "Find the top of a hidden curve by sound alone, then see how close you came." },
  { href: "/v2/chemistry", title: "Chemistry lab", say: "Walk water or ethanol atom by atom; each element has its own sound." },
  { href: "/v2/lab?preset=fixture-parabola", title: "Make it touchable", say: "Press E for a watertight 3D print, swell paper, a slate guide or a glue stencil." },
  { href: "/v2/cloud/studio", title: "Cloud studio", say: "Choose a mission or tell the AI coach your own idea, then find the missing part and take a challenge." },
  { href: "/v2/kit", title: "Teacher kit", say: "One ZIP of touch files for a whole subject." },
  { href: "/v2/tlx", title: "Measure the workload", say: "The NASA-TLX recorder, with no personal data." },
  { href: "/v2/costs", title: "What it costs", say: "Every number with its source; study numbers stay pending until recorded." },
];

/** A five minute tour of Unseen 2.0 for judges and visitors (5.5). */
export function TourPage() {
  const lite = useSyncExternalStore(subscribeLite, isLite, () => false);
  return (
    <main id="main" className={s.page}>
      <h1>Site tour</h1>
      <p>Seven stops, about five minutes. Use headphones: left and right carry meaning. Close your eyes for the blindfold challenge.</p>
      <p>Short on time? <Link href="/demo">Take the three minute demo</Link>: six stops, each one can play itself.</p>
      <ol>
        {STOPS.map((x, i) => (
          <li key={i}><Link href={x.href}>{x.title}</Link>: {x.say}</li>
        ))}
      </ol>
      <section className={s.panel} aria-labelledby="t-lite">
        <h2 id="t-lite">Lite mode</h2>
        <p>For old phones and paid data: shorter sounds and lighter pages.</p>
        <label>
          <input type="checkbox" checked={lite} onChange={(e) => setLite(e.target.checked)} /> Lite mode
        </label>
      </section>
    </main>
  );
}
