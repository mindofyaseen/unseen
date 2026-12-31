"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { renderSpec } from "@unseen/engine";
import { toSoundSpecs } from "@/core/v2/cloud";
import s from "../v2/lab/v2.module.css";
import { cacheComparison, DRILL, drillBriefing, drillFixSay, drillParts, runDrillFix } from "./cloud";
import type { StopProps } from "./Stops";
import { STUDIO_HREF, STUDIO_LINES } from "./steps";

/**
 * Stop 4: a small API plan plays before and after a cache, then the difference is said. It ends with a way into
 * the Cloud studio, where the judge builds a plan by keyboard. The words are always shown.
 */
export function BreatheStop({ speak }: StopProps) {
  const comparison = useMemo(() => cacheComparison(), []);
  const ctx = useRef<AudioContext | null>(null);
  useEffect(() => () => void ctx.current?.close(), []);

  const play = () => {
    speak(["First the plan without a cache, then a short silence, then with a cache.", ...comparison.summary]);
    if (typeof AudioContext === "undefined") return;
    const ac = (ctx.current ??= new AudioContext());
    void ac.resume();
    const specs = toSoundSpecs(comparison.score);
    const t0 = ac.currentTime + 0.3;
    comparison.score.events.forEach((e, i) => renderSpec(ac, specs[i]!, { dest: ac.destination, pan: e.pan, when: t0 + e.atMs / 1000 }));
  };

  return (
    <>
      <p>
        A cloud plan can be heard. Each request path is a voice: its pace is the traffic and its echo is the wait. Here is a small
        API with a database, played once as it is and once with a cache beside the worker.
      </p>
      <div className={s.row}>
        <button type="button" onClick={play}>Play before and after a cache</button>
      </div>
      <h3>What changes</h3>
      <ul aria-label="What changes" data-demo-summary>
        {comparison.summary.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h3>Build one yourself</h3>
      <p>In the Cloud studio a blind student builds a plan by keyboard and an AI coach helps. Try these steps there.</p>
      <ol aria-label="Steps in the Cloud studio" data-demo-studio>
        {STUDIO_LINES.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <div className={s.row}>
        <button type="button" onClick={() => speak(STUDIO_LINES)}>Hear the studio steps</button>
        <Link href={STUDIO_HREF}>Open the Cloud studio</Link>
      </div>
    </>
  );
}

/** Stop 5: an outage drill, run here as a local simulation with no server. */
export function DrillStop({ speak }: StopProps) {
  const briefing = useMemo(() => drillBriefing(), []);
  const parts = useMemo(() => drillParts(), []);
  const [result, setResult] = useState<ReturnType<typeof runDrillFix> | null>(null);
  const brief = () => speak(briefing);
  const fix = () => {
    const r = runDrillFix();
    setResult(r);
    speak([r.why, ...r.debrief]);
  };

  return (
    <>
      <p>
        In a real class the teacher starts the drill and every student hears it at the same moment. Here it runs alone in this browser,
        as a local simulation.
      </p>
      <h3>{DRILL.title}</h3>
      <div className={s.row}>
        <button type="button" onClick={brief}>Hear the briefing</button>
      </div>
      <ul aria-label="Briefing">
        {briefing.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <h3>The plan you start from</h3>
      <ul aria-label="The plan you start from">
        {parts.map((p, i) => (
          <li key={`${p}-${i}`}>{p}</li>
        ))}
      </ul>
      <p>The fix: {drillFixSay()}</p>
      <div className={s.row}>
        <button type="button" onClick={fix}>Apply the fix</button>
      </div>
      {result && (
        <ul aria-label="What happened" data-demo-result>
          {[result.why, ...result.debrief].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </>
  );
}
