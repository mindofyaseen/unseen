"use client";

import { useMemo, useSyncExternalStore } from "react";

/**
 * Where the learner came from, kept for this tab (Motion Guide, "How pages hand over"). For each page:
 * the link used to leave it and the scroll it was left at, so going back returns to the same place. And
 * the last page with a task on it, so a detour through Voice settings, Offline or Privacy can lead back.
 */
const LEFT = "unseen.left:";
const TASK = "unseen.task";

/** Pages visited on the way through something else. They never become the way back themselves. */
export const isDetour = (path: string) =>
  path === "/voice" || path === "/offline" || path === "/privacy";

export interface Left {
  /** The link's own `href`, and which of the links with that address it was; none when asked by voice. */
  href: string | null;
  index: number;
  y: number;
}
export interface Origin {
  href: string;
  title: string;
}

const here = () => location.pathname + location.search;
const read = (key: string): string | null => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: Left | Origin) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode: Back still works, focus starts at the top.
  }
};
const parse = <T>(raw: string | null): T | null => {
  try {
    return JSON.parse(raw ?? "null") as T | null;
  } catch {
    return null;
  }
};

export const linksTo = (href: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(
    (a) => a.getAttribute("href") === href,
  );

/** The page's name as its title says it, without the site's. */
const pageName = () =>
  location.pathname === "/"
    ? "the film"
    : document.title.replace(/: (Learn on )?Unseen$/, "");

/** Call it as the page is left: with the link that was used, or with nothing when it was asked for. */
export function leavePage(link?: HTMLAnchorElement): void {
  const href = link?.getAttribute("href") ?? null;
  write(LEFT + here(), {
    href,
    index: link && href ? linksTo(href).indexOf(link) : -1,
    y: Math.round(scrollY),
  });
  if (!isDetour(location.pathname))
    write(TASK, { href: here(), title: pageName() });
}

/** How the page open now was last left, or null. */
export const howLeft = (): Left | null => parse<Left>(read(LEFT + here()));

/**
 * The page that opens as it was left: the one that Back, or a link marked `data-back`, leads to. It is kept
 * by its address, because on a busy device Back can be pressed before the page it leaves has got here.
 */
export function wayBack() {
  let to: string | null = null;
  return {
    /** The page Back leads to, or null for a link to a new one. */
    leadsTo(path: string | null): void {
      to = path;
    },
    /** Whether the page that is here now opens as it was left. `now` is where the browser already is. */
    arrived(path: string, now: string): boolean {
      const back = to === path;
      if (now === path) to = null;
      return back;
    },
  };
}

const never = () => () => {};
/** The last page with a task on it, for the way back. */
export function useOrigin(): Origin | null {
  const raw = useSyncExternalStore(
    never,
    () => read(TASK),
    () => null,
  );
  return useMemo(() => parse<Origin>(raw), [raw]);
}
