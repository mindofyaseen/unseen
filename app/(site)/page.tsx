import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { DownloadRelief } from "@/components/film/DownloadRelief";
import { FilmProgress } from "@/components/film/FilmProgress";
import { FirstFrame } from "@/components/film/FirstFrame";
import { FilmSound } from "@/components/film/FilmSound";
import { HearScroll } from "@/components/film/HearScroll";
import { ChapterStill } from "@/components/film/ChapterStill";
import { LastWave } from "@/components/film/LastWave";
import { ParabolaFigure } from "@/components/film/ParabolaFigure";
import { PlayParabola } from "@/components/film/PlayParabola";
import { SmoothScroll } from "@/components/film/SmoothScroll";
import { GROUPS, HELP } from "@/components/ui/siteMap";
import { CHAPTERS, shareOf } from "@/scenes/film/director";
import s from "./home.module.css";

const DESCRIPTION =
  "A U-shaped curve falls from (−3, 5), crosses the x-axis at −2, turns at its lowest point (0, −4), crosses again at 2 and rises to (3, 5).";

/**
 * One block of film text. It stays pinned in place and crossfades while progress is inside
 * [from, to]; it never slides over the film. Its DOM order is the reading order.
 */
function Copy({
  from,
  to,
  label,
  className = "",
  children,
}: {
  from: number;
  to: number;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`${s.copy} ${className}`}
      data-from={from}
      data-to={to}
      aria-labelledby={label}
    >
      {children}
    </section>
  );
}

/** A word of the title: the opening's wave reaches the ones next to the lamp first. */
function Lit({ at, children }: { at: number; children: ReactNode }) {
  return (
    <span className={s.lit} style={{ "--at": at } as CSSProperties}>
      {children}
    </span>
  );
}

/** The chapter's number and its name, the same as on the rail. */
function Eyebrow({ n }: { n: number }) {
  return (
    <p className={s.eyebrow}>
      <span className="mono">
        0{n} / 0{CHAPTERS.length}
      </span>
      <span className={s.rule} aria-hidden="true" />
      {CHAPTERS[n - 1]!.title}
    </p>
  );
}

export default function Home() {
  return (
    <main id="main" className={s.main}>
      <FilmProgress />
      <FilmSound />
      <SmoothScroll />
      <div id="film" className={s.film}>
        {/* The first chapter is the first screen; the others have their places in the track below. */}
        <section
          id={CHAPTERS[0]!.id}
          className={s.hero}
          aria-labelledby="h-listen"
        >
          <div className={s.heroText}>
            <h1 id="h-listen" className={s.display}>
              <Lit at={2}>Hear</Lit> <Lit at={1}>a</Lit>{" "}
              <Lit at={0}>graph.</Lit>
              <br />
              <Lit at={2}>Feel</Lit> <Lit at={1}>its</Lit>{" "}
              <Lit at={0}>
                <em>shape.</em>
              </Lit>
            </h1>
            <p className={s.lede}>
              Unseen is a website for blind students. It turns graphs into
              sound, Braille and 3D prints, so they can learn with their class.
            </p>
            <PlayParabola />
            <div className={s.quiet}>
              <Link href="/start">New here? Start here: five short steps, about two minutes.</Link>
              <Link href="/demo">Judging Unseen? Take the three minute demo.</Link>
              <a href="#directory">Skip to all pages</a>
              <details className={s.details}>
                <summary>Describe this graph</summary>
                <p>{DESCRIPTION}</p>
              </details>
            </div>
            {/* The picture's place, in every layout: beside the words, or the rest of the screen under
                them. The film frames its shots in it, and until the film can draw, its first frame is
                already here. */}
            <div
              className={s.plotSlot}
              data-plot
              data-plot-slot
              aria-hidden="true"
            >
              <FirstFrame />
              <span className={s.openingWave} />
            </div>
          </div>
          <div className={s.still} data-plot>
            <ParabolaFigure />
          </div>
        </section>

        <div className={s.stage}>
          <Copy from={0.055} to={0.24} label="h-pitch">
            <ChapterStill kind="pitch" />
            <Eyebrow n={1} />
            <h2 id="h-pitch" className={s.question}>
              You hear the line go up and <em>down.</em>
            </h2>
            <p className={s.lede}>
              High on the graph is a high sound, low is a low sound. So a blind
              student can follow it by ear.
            </p>
            <p className={s.row}>
              <HearScroll />
            </p>
          </Copy>

          <Copy from={0.24} to={0.36} label="h-explore">
            <ChapterStill kind="explore" />
            <Eyebrow n={2} />
            <h2 id="h-explore" className={s.question}>
              Find the lowest point by <em>ear.</em>
            </h2>
            <p className={s.lede}>
              It is where the sound is lowest. Go there with the arrow keys and
              hear where you are: <span className={s.whole}>(0, −4)</span>.
            </p>
            <p className={s.row}>
              <Link href="/explore" className="btn btn-primary">
                Try this graph
              </Link>
            </p>
          </Copy>

          <Copy from={0.36} to={0.585} label="h-make">
            <ChapterStill kind="make" />
            <Eyebrow n={3} />
            <h2 id="h-make" className={s.question}>
              Print it in 3D and feel the <em>line.</em>
            </h2>
            <p className={s.lede}>
              The line is raised and the labels are in Braille. A finger finds
              the same lowest point.
            </p>
            <p className={s.row}>
              <DownloadRelief />
            </p>
          </Copy>

          <Copy from={0.614} to={0.78} label="h-learn">
            <ChapterStill kind="learn" />
            <Eyebrow n={4} />
            <h2 id="h-learn" className={s.question}>
              It works for other diagrams <em>too.</em>
            </h2>
            <p className={s.lede}>
              60 lessons with circuits, molecules, triangles and charts, from
              grade 9 to university.
            </p>
            <p className={s.row}>
              <Link href="/learn" className="btn btn-primary">
                See all lessons
              </Link>
            </p>
          </Copy>

          <Copy from={0.78} to={1} label="h-teach">
            <ChapterStill kind="teach" />
            <Eyebrow n={5} />
            <h2 id="h-teach" className={s.question}>
              The whole class can join <em>in.</em>
            </h2>
            <p className={s.lede}>
              The teacher asks one question. Every student finds the answer: by
              ear, by touch or by sight.
            </p>
            <p className={s.row}>
              <Link href="/teacher" className="btn btn-primary">
                Open the teacher page
              </Link>
            </p>
          </Copy>
        </div>
        <div className={s.track} aria-hidden="true">
          {CHAPTERS.slice(1).map((c) => (
            <span
              key={c.id}
              id={c.id}
              className={s.anchor}
              style={{ "--share": shareOf(c.jump) } as CSSProperties}
            />
          ))}
        </div>
        {/* After the film: the point's last wave (LastWave). */}
        <div className={s.coda} data-coda aria-hidden="true" />
      </div>
      <LastWave />

      <nav className={s.rail} aria-label="Film chapters" data-film-rail>
        <ol>
          {CHAPTERS.map((c, i) => (
            <li key={c.id}>
              <a href={`#${c.id}`} data-chapter-link={c.id}>
                <span className="mono">0{i + 1}</span>
                <span className={s.railTitle}>{c.title}</span>
              </a>
            </li>
          ))}
        </ol>
        <span className={s.railLine} aria-hidden="true" />
      </nav>

      <footer
        id="directory"
        className={s.footer}
        tabIndex={-1}
        aria-labelledby="h-directory"
      >
        <h2 id="h-directory" className={s.footerTitle}>
          Everything in <em>Unseen</em>
        </h2>
        <div className={s.groups}>
          {GROUPS.map(({ main, more }) => (
            <section key={main.href} aria-label={main.title}>
              <h3 className={s.groupTitle}>
                <Link href={main.href}>{main.title}</Link>
              </h3>
              <p className={s.groupHint}>{main.hint}</p>
              <ul>
                {more.map(({ href, title }) => (
                  <li key={href}>
                    <Link href={href}>{title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className={s.colophon}>
          <p>Made for blind students and their teachers.</p>
          <ul>
            {HELP.map(({ href, title }) => (
              <li key={href}>
                <Link href={href}>{title}</Link>
              </li>
            ))}
          </ul>
        </div>
      </footer>
    </main>
  );
}
