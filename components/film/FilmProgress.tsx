"use client";

import { useEffect } from "react";
import { worldOf } from "@/components/stage/lights";
import { stage } from "@/components/stage/store";
import { reducedMotion } from "@/components/ui/motion";
import {
  FILM_DOC_ID,
  W,
  chapterAt,
  curveY,
  pointXAt,
  printAt,
  shareOf,
  worldAt,
} from "@/scenes/film/director";
import { codaAt, stillCoda } from "@/scenes/film/coda";
import { WORDS_GAP, clearArea, type Rect } from "@/scenes/stage/framing";

/** Length of each text fade, in progress: out before the boundary, in after it. */
const FADE = 0.012;
/** The hero's scroll is this first part of the film: the camera draws back to the whole graph. */
const OPENING = W.arrival[1];
/** The chapter rail comes when the first screen's words are on their way out: until then it is one thing too many. */
const RAIL_AT = 0.04;
const unit = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The film runs from the very top of the page (scroll 0). Scrolling down to the end of the hero
 * (`hero`, in page pixels) plays its first part (0 to OPENING); the rest plays everything after.
 */
function progressFor(scrolled: number, hero: number, range: number): number {
  if (scrolled <= hero) return OPENING * unit(scrolled / Math.max(1, hero));
  return (
    OPENING +
    (1 - OPENING) * unit((scrolled - hero) / Math.max(1, range - hero))
  );
}

function scrollFor(p: number, hero: number, range: number): number {
  if (p <= OPENING) return (p / OPENING) * hero;
  return hero + shareOf(p) * (range - hero);
}

/** The box around these places on the screen. */
function around(places: readonly DOMRect[]): Rect | null {
  const seen = places.filter((r) => r.width && r.height);
  if (!seen.length) return null;
  return [
    Math.min(...seen.map((r) => r.left)),
    Math.min(...seen.map((r) => r.top)),
    Math.max(...seen.map((r) => r.right)),
    Math.max(...seen.map((r) => r.bottom)),
  ];
}

/** What a chapter says, without its still figure. */
const piecesOf = (chapter: Element) =>
  [...chapter.children].filter((el) => !el.classList.contains("chapter-still"));

/** The box around the words of every chapter: the picture keeps clear of all of them, so it has one place for the whole film. */
const wordsBox = (chapters: readonly Element[]) =>
  around(
    chapters.flatMap(piecesOf).map((piece) => piece.getBoundingClientRect()),
  );

/** Where a chapter's words really stand, one box for each piece: a paragraph's own box is wider than its longest line. */
const linesOf = (chapter: Element): Rect[] =>
  piecesOf(chapter).flatMap((piece) => {
    const text = document.createRange();
    text.selectNodeContents(piece);
    const buttons = [piece, ...piece.querySelectorAll("*")].filter((el) =>
      el.matches("a, button"),
    );
    const box = around([
      ...text.getClientRects(),
      ...buttons.map((el) => el.getBoundingClientRect()),
    ]);
    return box ? [box] : [];
  });

const same = (a: Rect | null, b: Rect | null) =>
  !!a && !!b && a.every((v, i) => Math.abs(v - b[i]!) < 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const mixRect = (a: Rect, b: Rect, k: number): Rect => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k),
  lerp(a[2], b[2], k),
  lerp(a[3], b[3], k),
];
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Reads scroll through #film and publishes progress (0 to 1) and the clear area (the part of the
 * screen the text leaves for the picture) to the stage. Sets data-world ("dark" or "paper") and data-film ("in", "after") on <html>, fades the
 * pinned film text and marks the current chapter. Every DOM write happens only when its value
 * changes: writes on <html> restyle the whole page, so they must stay rare.
 */
export function FilmProgress() {
  useEffect(() => {
    const film = document.getElementById("film");
    const hero = film?.querySelector<HTMLElement>("section");
    if (!film || !hero) return;
    const html = document.documentElement;
    const footer = document.getElementById("directory");
    const coda = film.querySelector<HTMLElement>("[data-coda]");
    const slot = hero.querySelector<HTMLElement>("[data-plot-slot]");
    const railNav = document.querySelector<HTMLElement>("[data-film-rail]");
    const rail = [
      ...document.querySelectorAll<HTMLAnchorElement>("[data-chapter-link]"),
    ];
    const copies = [...film.querySelectorAll<HTMLElement>("[data-from]")].map(
      (el) => ({
        el,
        from: Number(el.dataset.from),
        to: Number(el.dataset.to),
        o: -1,
      }),
    );
    let frame = 0;
    let chapterNow = "";
    let railP = -1;
    let heroEnd = 0;
    let range = 0;
    let codaLength = 1;
    const make = copies.find((c) => chapterAt(c.from) === "make")?.el;
    /** The words' side of the screen in the film, and whether the picture stands beside the hero's words. */
    let words: Rect | null = null;
    /** Where the print's own words stand on its page. */
    let printWords: readonly Rect[] = [];
    let beside = false;

    /** Page-scroll positions: where the hero ends, where the film ends and how long the coda after it is. */
    const measure = () => {
      const filmTop = scrollY + film.getBoundingClientRect().top;
      codaLength = Math.max(1, coda?.offsetHeight ?? 1);
      heroEnd = filmTop + hero.offsetHeight;
      range = filmTop + film.offsetHeight - innerHeight - codaLength;
      words = wordsBox(copies.map((c) => c.el));
      printWords = make ? linesOf(make) : [];
      beside = !!slot && getComputedStyle(slot).position === "fixed";
    };

    /**
     * The picture's place. Beside the words it is one box that never moves. Where the words stack it is
     * the room under them: as the hero's words leave by the top, the picture takes the room they give up,
     * until it meets the place where the film's words stand. So nothing ever crosses anything.
     */
    const place = (bottom: number): Rect => {
      const r = slot?.getBoundingClientRect();
      if (r && beside) return [r.left, r.top, r.right, r.bottom];
      const area = clearArea(innerWidth, words, 0, bottom);
      if (!r?.height) return area;
      const room: Rect = [0, r.top, innerWidth, Math.max(bottom, r.bottom)];
      if (area[0] > 1) {
        // On a phone on its side the film's words stand beside the picture: glide there.
        const gone = hero.getBoundingClientRect().bottom / innerHeight;
        return mixRect(room, area, smooth(0.6, 0.2, gone));
      }
      return [0, Math.max(area[1], room[1]), innerWidth, room[3]];
    };

    /** The print has all the room its own words leave, beside them or under them (see `printAt`). */
    const printRoom = (room: Rect): Rect => {
      if (!printWords.length) return room;
      return room[0] > 1
        ? [
            Math.max(...printWords.map((r) => r[2])) + WORDS_GAP,
            room[1],
            room[2],
            room[3],
          ]
        : [
            0,
            Math.max(...printWords.map((r) => r[3])) + WORDS_GAP,
            room[2],
            room[3],
          ];
    };

    const update = () => {
      frame = 0;
      const p = progressFor(scrollY, heroEnd, range);
      const past = unit((scrollY - range) / codaLength);
      const still = html.dataset.stage === "still" || reducedMotion();
      const after = still ? stillCoda(past) : past;
      const end = codaAt(after);

      // The rail leaves with the last words; then the picture has the whole screen, down to the directory.
      const railTop = railNav
        ? lerp(railNav.getBoundingClientRect().top, innerHeight, end.centred)
        : innerHeight;
      const bottom = Math.max(
        1,
        Math.min(
          railTop,
          footer ? footer.getBoundingClientRect().top : innerHeight,
        ),
      );
      const room = place(bottom);
      const clear = mixRect(
        mixRect(room, printRoom(room), printAt(p)),
        [0, 0, innerWidth, bottom],
        end.centred,
      );
      const s = stage.get();
      // Words measured anew count as a new place, so the stage draws it again.
      const nextClear =
        printWords === s.printWords && same(clear, s.clear) ? s.clear : clear;
      if (s.film !== p || nextClear !== s.clear || s.coda !== after)
        stage.set({ film: p, clear: nextClear, printWords, coda: after });

      // In the dark only the picture of Make is lit; the film ends in the light the learner chose.
      const world = s.lightsOn ? "paper" : worldAt(p);
      if (html.dataset.world !== world) html.dataset.world = world;
      const where = end.words < 0.5 ? "after" : "in";
      if (html.dataset.film !== where) html.dataset.film = where;

      const pr = Math.round(p * 1000) / 1000;
      if (railNav && pr !== railP) {
        railP = pr;
        railNav.style.setProperty("--film", String(pr));
        railNav.toggleAttribute("data-on", pr >= RAIL_AT);
      }

      for (const c of copies) {
        // Sequential, not overlapping: the old text has left before the new text arrives.
        const fadeIn = unit((p - c.from) / FADE);
        // The last ones leave in the coda.
        const fadeOut = c.to >= 1 ? end.words : unit((c.to - p) / FADE);
        const o = Math.round(Math.min(fadeIn, fadeOut) * 100) / 100;
        if (o === c.o) continue;
        c.o = o;
        c.el.style.setProperty("--o", String(o));
        c.el.toggleAttribute("data-active", o > 0.5);
      }

      const chapter = chapterAt(p);
      if (chapter !== chapterNow) {
        chapterNow = chapter;
        for (const a of rail) {
          if (a.dataset.chapterLink === chapter)
            a.setAttribute("aria-current", "step");
          else a.removeAttribute("aria-current");
        }
      }
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onResize = () => {
      measure();
      request();
    };

    // Keyboard focus inside a hidden block of text scrolls the film to that block, so it shows.
    const onFocus = (e: FocusEvent) => {
      const block = copies.find((c) => c.el.contains(e.target as Node));
      if (!block || block.el.hasAttribute("data-active")) return;
      scrollTo({
        top: scrollFor(block.from + FADE, heroEnd, range),
        behavior: "instant",
      });
    };

    // A new visit to the film: whatever point travelled out last time is no longer the learner's.
    if (stage.get().handover) stage.set({ handover: null });
    measure();
    update();
    // The words take their final size with their fonts.
    let here = true;
    void document.fonts?.ready.then(() => here && onResize());
    addEventListener("scroll", request, { passive: true });
    addEventListener("resize", onResize);
    film.addEventListener("focusin", onFocus);
    let lights = stage.get().lightsOn;
    const off = stage.subscribe((s) => {
      if (s.lightsOn === lights) return;
      lights = s.lightsOn;
      request();
    });
    return () => {
      here = false;
      cancelAnimationFrame(frame);
      removeEventListener("scroll", request);
      removeEventListener("resize", onResize);
      film.removeEventListener("focusin", onFocus);
      off();
      // The point on the graph travels with the learner, while it is still on the graph.
      const { film: last, playX } = stage.get();
      const x =
        last !== null && last < W.release[0] ? pointXAt(last, playX) : null;
      stage.set({
        film: null,
        coda: 0,
        clear: null,
        printWords: [],
        handover:
          x === null ? null : { docId: FILM_DOC_ID, at: [x, curveY(x)] },
      });
      html.dataset.world = worldOf(stage.get().lightsOn);
      delete html.dataset.film;
    };
  }, []);

  return null;
}
