"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type CSSProperties } from "react";
import { AccessPanel } from "@/components/access/AccessPanel";
import type { PageInfo } from "@/components/page/pages";
import { GROUPS, HELP, groupOf } from "./siteMap";
import { useSheet, useTopLayer } from "./useSheet";

/** How long the menu's curve takes to draw itself, left to right. */
const DRAW_MS = 420;
/** How long it takes to draw back, right to left, as the menu closes (inside the 140 ms close). */
const UNDRAW_MS = 100;
/**
 * The curve runs over the five columns (24 px apart, `.menu-groups`) and a point stands over the first
 * letters of each. Its height there is worked out for the widest menu; on a narrower one it is a pixel off.
 */
const HEIGHT = 84;
const GAP = 24;
const WIDEST = 1280;
const stationX = (i: number) =>
  (i * (WIDEST + GAP)) / GROUPS.length / WIDEST + 8 / WIDEST;
const curveY = (x: number) => HEIGHT - 8 - 68 * ((x - 0.5) / 0.5) ** 2;
const CURVE = Array.from({ length: 101 }, (_, i) => {
  const x = i / 100;
  return `${i ? "L" : "M"}${x * 1000} ${curveY(x).toFixed(1)}`;
}).join(" ");
/**
 * When the line reaches a column: opening, its point and its words light up then; closing, the line
 * leaves the last column first and each one dims as it passes.
 */
const lineReaches = (i: number) =>
  ({
    "--reach": `${Math.round(stationX(i) * DRAW_MS)}ms`,
    "--unreach": `${Math.round((1 - stationX(i)) * UNDRAW_MS)}ms`,
  }) as CSSProperties;

/**
 * Every page of the site, by the five things you can do (PLAN 5b, "One list of names"): the same names as
 * in the header, and under each name what you do there. The curve above them is the site's sign; the
 * orange point marks the group you are in.
 * Opening is a small version of the film: the line draws itself and each column lights as the line
 * reaches it. Closing is the same in reverse within 140 ms (`useSheet`); Escape closes and returns focus;
 * a link closes it. On a wide screen Settings has its own place in the header, so the Menu leaves it out.
 */
export function SiteMenu() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const here = groupOf(path);
  const { phase, sheet: sheetProps } = useSheet(open);
  const close = () => setOpen(false);
  useTopLayer(open, sheet, button, close);

  const link = ({ href, title }: PageInfo) => (
    <Link
      href={href}
      onClick={close}
      aria-current={path === href ? "page" : undefined}
    >
      {title}
    </Link>
  );

  return (
    <div className="menu">
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-expanded={open}
        aria-controls="site-menu"
        onClick={() => setOpen(!open)}
      >
        <span className="menu-mark" aria-hidden="true">
          <span />
          <span />
        </span>
        Menu
      </button>
      <div
        id="site-menu"
        ref={sheet}
        className="sheet menu-sheet"
        {...sheetProps}
      >
        <div className="menu-inner">
          <div className="menu-map" aria-hidden="true">
            <svg
              className="menu-curve"
              viewBox={`0 0 1000 ${HEIGHT}`}
              preserveAspectRatio="none"
            >
              <path d={CURVE} vectorEffect="non-scaling-stroke" />
            </svg>
            {GROUPS.map(({ main }, i) => (
              <span
                key={main.href}
                className={i === here ? "menu-locator" : "menu-station"}
                style={{
                  left: `calc((100% + ${GAP}px) * ${i / GROUPS.length} + 8px)`,
                  top: `${(curveY(stationX(i)) / HEIGHT) * 100}%`,
                  ...lineReaches(i),
                }}
              />
            ))}
          </div>

          <div className="menu-groups">
            {GROUPS.map(({ main, more }, i) => (
              <section
                key={main.href}
                aria-labelledby={`menu-${i}`}
                data-here={i === here || undefined}
                style={lineReaches(i)}
              >
                <h2 id={`menu-${i}`} className="menu-title">
                  {link(main)}
                </h2>
                <p className="menu-hint">{main.hint}</p>
                <ul>
                  {more.map((page) => (
                    <li key={page.href}>
                      {link(page)}
                      <p className="menu-hint">{page.hint}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="menu-foot">
            <section aria-labelledby="menu-access-h" className="menu-access">
              <h2 id="menu-access-h" className="menu-title">
                Settings
              </h2>
              {phase !== "closed" && <AccessPanel leave={close} />}
            </section>
            <ul className="menu-help" aria-label="Help and Home">
              <li>
                <Link
                  href="/"
                  onClick={close}
                  aria-current={path === "/" ? "page" : undefined}
                >
                  Home
                </Link>
              </li>
              {HELP.map((page) => (
                <li key={page.href}>{link(page)}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
