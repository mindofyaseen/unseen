"use client";
import Link from "next/link";

import { useRef, type KeyboardEvent } from "react";
import { isUnlocked, LEVELS, type Level } from "@/core/v2/cloud";
import s from "../lab/v2.module.css";
import { Breathe } from "./Breathe";
import { Builder } from "./Builder";
import { CrisisPanel } from "./CrisisPanel";
import { ExportPanel } from "./ExportPanel";
import { Mentor } from "./Mentor";
import { StoryPlayer } from "./StoryPlayer";
import { UnderHoodPanel } from "./UnderHoodPanel";
import { lockedReason, useCloud, type PanelProps } from "./useCloud";

/**
 * AWS Playground by Ear: four levels in a tab list. A locked level stays in the list and says why it
 * is locked, so nobody has to guess. Every change is said in one polite live region.
 */
export function CloudPlayground() {
  const cloud = useCloud();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const props: PanelProps = { graph: cloud.graph, setGraph: cloud.setGraph, say: cloud.say, progress: cloud.progress, setProgress: cloud.setProgress };

  const onKey = (e: KeyboardEvent, i: number) => {
    const last = LEVELS.length - 1;
    const to = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (to < 0) return;
    e.preventDefault();
    tabs.current[to]?.focus();
  };

  const open = (level: Level) => {
    cloud.setLevel(level);
    if (isUnlocked(cloud.progress, level)) cloud.say(`Level ${level}: ${LEVELS[level].title}.`);
  };

  return (
    <main id="main" className={s.page}>
      <h1>AWS Playground by Ear</h1>
      <p>
        Learn how the cloud works by listening and building. Nothing here touches real AWS. Every part, link and result is
        said out loud, and your plan stays on this device.
      </p>
      <p>
        Want to build your own app with an AI coach? <Link href="/v2/cloud/studio">Open Cloud studio</Link>.
      </p>
      <div role="tablist" aria-label="Levels" className={s.buttons}>
        {LEVELS.map((l, i) => {
          const locked = !isUnlocked(cloud.progress, l.level);
          return (
            <button
              key={l.level}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`cloud-tab-${l.level}`}
              aria-selected={cloud.level === l.level}
              aria-controls="cloud-level"
              aria-describedby={locked ? `cloud-lock-${l.level}` : undefined}
              tabIndex={cloud.level === l.level ? 0 : -1}
              onKeyDown={(e) => onKey(e, i)}
              onClick={() => open(l.level)}
            >
              Level {l.level}: {l.title}
              {locked ? ", locked" : ""}
            </button>
          );
        })}
      </div>
      <div hidden>
        {LEVELS.map((l) => (
          <span key={l.level} id={`cloud-lock-${l.level}`}>
            {lockedReason(cloud.progress, l.level)}
          </span>
        ))}
      </div>
      <section id="cloud-level" role="tabpanel" aria-labelledby={`cloud-tab-${cloud.level}`} className={s.panel}>
        {cloud.level === 0 && <StoryPlayer {...props} />}
        {cloud.level === 1 && <Builder {...props} />}
        {cloud.level === 2 && <CrisisPanel {...props} />}
        {cloud.level === 3 && <UnderHoodPanel {...props} />}
      </section>
      {cloud.level > 0 && <Mentor {...props} />}
      {cloud.level > 0 && <Breathe {...props} />}
      <ExportPanel {...props} />
      <p aria-live="polite" role="status" className={s.sr}>
        {cloud.said}
      </p>
    </main>
  );
}
