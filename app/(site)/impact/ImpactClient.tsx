"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { digits } from "@/components/impact/chart";
import { PAGES } from "@/components/page/pages";
import { useChartPlayer } from "@/components/impact/useChartPlayer";
import s from "@/components/page/paper.module.css";
import type { ImpactStats } from "@/server/impact";
import { charts, totals } from "./figures";
import { HeardChart } from "./HeardChart";
import i from "./impact.module.css";

/**
 * Impact (design plan, "18 Impact"): "What has been used?" The last update, a few real totals each
 * with the time it covers and what it counts, then charts that say the same thing through their
 * heading, table, marks and sound. With no figures, it says so; zero and unavailable are different
 * words.
 */
export function ImpactClient() {
  const [stats, setStats] = useState<ImpactStats | null | "none">(null);
  const { regions, hearing, hear, stop } = useChartPlayer();

  useEffect(() => {
    let live = true;
    void fetch("/api/impact", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<ImpactStats>) : null))
      .catch(() => null)
      .then((d) => live && setStats(d ?? "none"));
    return () => {
      live = false;
    };
  }, []);

  if (stats === null)
    return (
      <main id="main" className={s.main}>
        <h1 className={s.title}>{PAGES.impact.title}</h1>
        <p className={s.lede}>Loading the figures.</p>
      </main>
    );
  if (stats === "none")
    return (
      <main id="main" className={s.main}>
        <p className={s.eyebrow}>{PAGES.teacher.title}</p>
        <h1 className={s.title}>{PAGES.impact.title}</h1>
        <p className={s.lede}>
          No figures are available right now. They come from Unseen&apos;s own
          records and cannot be reached at the moment.
        </p>
        <p className={s.muted}>
          The figures are totals only: no names, no answers and nothing that
          identifies a learner.{" "}
          <Link href="/privacy#how-long">How the data is kept</Link>
        </p>
      </main>
    );

  return (
    <main id="main" className={s.main}>
      {regions}
      <p className={s.eyebrow}>{PAGES.teacher.title}</p>
      <h1 className={s.title}>{PAGES.impact.title}</h1>
      <p className={s.lede}>
        Real counts from Unseen&apos;s own records. They count what was done,
        not what anyone learned.
      </p>
      <div className={`${s.muted} ${i.about}`}>
        <p>
          A total holds a day, an event and a number, nothing about a person. So
          it stays when the record itself is deleted.{" "}
          <Link href="/privacy#how-long">How the data is kept</Link>
        </p>
        <p>
          Last update{" "}
          {new Date(stats.generatedAt).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </p>
      </div>
      <dl className={i.totals}>
        {totals(stats).map(({ label, value, period, meaning }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="mono">{digits(value)}</dd>
            <dd className={i.period}>{period}</dd>
            <dd className={s.muted}>{meaning}</dd>
          </div>
        ))}
      </dl>
      {charts(stats).map((c) => (
        <HeardChart
          key={c.id}
          chart={c}
          hearing={hearing?.chart === c.id ? hearing : null}
          onHear={() => hear(c.id, c.series)}
          onStop={stop}
        />
      ))}
    </main>
  );
}
