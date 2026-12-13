"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import StageView from "@/components/stage/StageView";
import { useStage } from "@/components/stage/Stage";
import JudgeTour from "@/components/tour/JudgeTour";
import PlateFallback from "@/components/stage/PlateFallback";
import WorldSound from "@/components/sound/WorldSound";
import { STATIONS } from "@/scenes/world/stations";

// Three.js and the scene load after the first paint, in their own chunk.
const World = dynamic(() => import("@/scenes/world/World"), { ssr: false });

const DOC = assertTactileDoc(fixtures.parabola);

const TEXT: Record<(typeof STATIONS)[number]["id"], { body: string; cta: string }> = {
  curve: {
    body: "Move along a graph with the arrow keys. Pitch is height, your left and right ears are position, and every key point is announced: roots, the vertex, where the curve crosses an axis.",
    cta: "Hear a graph",
  },
  circuit: {
    body: "Walk a circuit node by node. Unseen solves it as you go, so the current, voltage and power at every part are spoken as exact numbers.",
    cta: "Walk a circuit",
  },
  plate: {
    body: "Every diagram becomes a touch copy: swell paper, an embosser page with Nemeth or UEB Braille, or a 3D printable relief like the one in the middle of the table.",
    cta: "Make a touch copy",
  },
  braille: {
    body: "On a refreshable Braille display the whole curve fits on one line of 8-dot cells, with the cursor felt as a full column.",
    cta: "Try the Braille line",
  },
  classroom: {
    body: "A teacher moves a slider and every student in the class hears the graph change at the same moment, each with their own voice and speed.",
    cta: "Join a class",
  },
};

/**
 * The flagship home page (ADR-043). The station list is the page: headings, text and links in
 * reading order. The 3D world beside it only follows along: the station in view, or the one
 * holding keyboard focus, is where the camera goes.
 */
export default function HomeClient() {
  const { reducedMotion } = useStage();
  const [active, setActive] = useState<number | null>(0);
  const list = useRef<HTMLOListElement>(null);


  // The station nearest the middle of the screen is the active one.
  useEffect(() => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>("[data-station]") ?? [])];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.station));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <main id="main" className="home-main">
      <section className="world-hero" aria-labelledby="home-title">
        <p className="world-eyebrow">For blind and low-vision STEM students</p>
        <h1 id="home-title">A STEM lab you can hear, touch and print.</h1>
        <p className="world-lede">
          Unseen turns graphs, circuits and diagrams into spatial sound, Braille and 3D printable relief, in any browser, with no special hardware. Blind students and
          sighted teachers work on the same diagram together.
        </p>
        <p className="home-actions">
          <a href="#tour" className="world-cta home-cta">
            Hear it in 60 seconds
          </a>
          <Link href="/world#lab" className="home-secondary">
            Go straight to the lab
          </Link>
          <WorldSound active={active} count={STATIONS.length} />
        </p>
      </section>

      <div className="home-world">
        <StageView className="home-stage" fallback={<PlateFallback doc={DOC} />}>
          <World active={active} still={reducedMotion} />
        </StageView>

        <section aria-labelledby="stations-title" className="home-stations">
          <h2 id="stations-title" className="sr-only">
            What you can do
          </h2>
          <ol ref={list}>
            {STATIONS.map((s, i) => (
              <li key={s.id} data-station={i} className="station" onFocus={() => setActive(i)}>
                <div className="station-text">
                  <p className="station-number" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </p>
                  <h3>{s.title}</h3>
                  <p>{TEXT[s.id].body}</p>
                  <Link href={s.href}>{TEXT[s.id].cta}</Link>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <JudgeTour doc={DOC} onStep={setActive} />
    </main>
  );
}
