import Link from "next/link";
import type { ReactNode } from "react";
import { PAGES } from "./pages";
import l from "./lost.module.css";
import s from "./paper.module.css";

/** The three things people come for. */
const WAYS = [PAGES.explore, PAGES.learn, PAGES.join];

/**
 * Stands in for a page that is missing or broke (PLAN 5b, "When a page is missing or breaks"): what
 * happened in a few words, then the ways on. The film's curve, printed, stops here: it runs out into dots
 * and the point waits at its end. Still and silent.
 */
export function LostPage({
  eyebrow,
  title,
  children,
  ways = true,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
  /** Off where the site's other pages cannot be reached, as in the embed player. */
  ways?: boolean;
}) {
  return (
    <main id="main" className={s.main}>
      <div className={l.lost}>
        <div>
          <p className={s.eyebrow}>{eyebrow}</p>
          <h1 className={s.title} tabIndex={-1}>
            {title}
          </h1>
          {children}
        </div>
        <svg className={l.figure} viewBox="0 0 440 250" aria-hidden="true">
          <path className="still-curve" d="M40 24Q166 304 292 192" />
          <path
            className={`still-curve still-thin ${l.dots}`}
            d="M292 192Q346 144 400 24"
          />
          <g className="still-locator" transform="translate(292 192)">
            <circle r="18" className="locator-gap" />
            <circle r="15" className="locator-rim" />
            <circle r="12" className="locator-dot" />
          </g>
        </svg>
      </div>
      {ways && (
        <ul className={l.ways} aria-label="Ways on">
          {WAYS.map(({ href, title: name, hint }) => (
            <li key={href}>
              <Link href={href}>{name}</Link>
              <p className={s.muted}>{hint}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
