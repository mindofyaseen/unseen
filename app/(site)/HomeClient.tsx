"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import StageView from "@/components/stage/StageView";
import { useStage } from "@/components/stage/Stage";
import JudgeTour from "@/components/tour/JudgeTour";
import PlateFallback from "@/components/stage/PlateFallback";
import WorldSound from "@/components/sound/WorldSound";
import { STATIONS, scrollProgress } from "@/scenes/world/stations";
import type { Telemetry } from "@/scenes/world/World";
import StageHud from "@/components/hud/StageHud";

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
 * The flagship home page (ADR-043, ADR-049). The hero and the station list are the page:
 * headings, text and links in reading order. The 3D world beside them only follows along: the
 * camera flies along its rail as the page scrolls (the overview over the hero, then each
 * station), and the station holding keyboard focus is the one lit. The HUD over the stage is
 * decorative and hidden from assistive technology; the same facts are in the text.
 */
export default function HomeClient() {
  const { reducedMotion } = useStage();
  const [active, setActive] = useState<number | null>(null);
  const hero = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const progress = useRef(-1);
  const readout = useRef<((t: Telemetry) => void) | null>(null);
  const telemetry = useCallback((t: Telemetry) => readout.current?.(t), []);
  const register = useCallback((write: ((t: Telemetry) => void) | null) => {
    readout.current = write;
  }, []);

  // Scroll progress for the camera rail, and the active station (the one nearest the middle).
  useEffect(() => {
    const sections = () => [hero.current, ...(list.current?.querySelectorAll<HTMLElement>("[data-station]") ?? [])].filter((e): e is HTMLElement => !!e);
    let frame = 0;
    const measure = () => {
      frame = 0;
      const centres = sections().map((el) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2;
      });
      const p = scrollProgress(centres, window.innerHeight / 2);
      progress.current = p;
      const nearest = Math.round(p);
      setActive(nearest < 0 ? null : nearest);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <main id="main" className="home-main">
      <div className="home-world">
        <div className="home-copy">
          <section ref={hero} className="home-hero" aria-labelledby="home-title">
            <p className="eyebrow">
              <span aria-hidden="true">[00]</span> For blind and low-vision STEM students
            </p>
            <h1 id="home-title" className="display">
              <span className="line">
                <span>A STEM lab</span>
              </span>{" "}
              <span className="line">
                <span>you can hear,</span>
              </span>{" "}
              <span className="line">
                <span>touch and print.</span>
              </span>
            </h1>
            <p className="lede">
              Unseen turns graphs, circuits and diagrams into spatial sound, Braille and 3D printable relief, in any browser, with no special hardware. Blind students and
              sighted teachers work on the same diagram together.
            </p>
            <p className="home-actions">
              <a href="#tour" className="btn btn-primary" data-magnetic>
                Hear it in 60 seconds
              </a>
              <Link href="/world#lab" className="btn btn-ghost" data-magnetic>
                Go straight to the lab
              </Link>
              <WorldSound active={active} count={STATIONS.length} />
            </p>
            <dl className="home-facts">
              <div>
                <dt>Hardware</dt>
                <dd>None. Any browser.</dd>
              </div>
              <div>
                <dt>Senses</dt>
                <dd>Sound, touch, Braille</dd>
              </div>
              <div>
                <dt>Account</dt>
                <dd>Not needed to try</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="stations-title" className="home-stations">
            <h2 id="stations-title" className="sr-only">
              What you can do
            </h2>
            <ol ref={list}>
              {STATIONS.map((s, i) => (
                <li key={s.id} data-station={i} className={active === i ? "station is-active" : "station"} onFocus={() => setActive(i)}>
                  <div className="station-text">
                    <p className="station-number" aria-hidden="true">
                      <span>{String(i + 1).padStart(2, "0")}</span>
                      <span className="station-of">/ {String(STATIONS.length).padStart(2, "0")}</span>
                    </p>
                    <h3>{s.title}</h3>
                    <p>{TEXT[s.id].body}</p>
                    <Link href={s.href} className="station-link" data-magnetic>
                      {TEXT[s.id].cta}
                      <span aria-hidden="true"> →</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="home-stage-wrap">
          <StageView className="home-stage" fallback={<PlateFallback doc={DOC} />}>
            <World active={active} still={reducedMotion} progress={progress} telemetry={telemetry} />
          </StageView>
          <StageHud active={active} titles={STATIONS.map((s) => s.title)} register={register} />
        </div>
      </div>

      <JudgeTour doc={DOC} onStep={setActive} />
    </main>
  );
}
