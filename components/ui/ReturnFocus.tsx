"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { focusHeading } from "./focus";
import { howLeft, leavePage, linksTo, wayBack, type Left } from "./origin";

/** What a learner does when they have stopped waiting for the page to come back as it was. */
const BUSY = ["keydown", "pointerdown", "wheel", "touchstart"] as const;
/** How long rows may take to arrive before the page is left as it is. */
const PATIENCE_MS = 8000;

/** Put focus back on the link that was used, or on the button of the closed sheet it is in. */
function settle({ href, index, y }: Left): boolean {
  const link = href ? linksTo(href)[index] : undefined;
  if (href && !link) return false;
  const sheet = link?.closest("[hidden]");
  const control = sheet
    ? document.querySelector<HTMLElement>(`[aria-controls="${sheet.id}"]`)
    : (link ?? document.getElementById("speak"));
  if (Math.abs(scrollY - y) > 2) scrollTo({ top: y, behavior: "instant" });
  control?.focus({ preventScroll: true });
  return true;
}

/**
 * Restore a page as it was left. Rows that come from the server arrive after the page does, so this
 * waits for the link to be there, until the learner does something else.
 */
function restore(left: Left): () => void {
  let timer = 0;
  const late = new MutationObserver(() => settle(left) && stop());
  const stop = () => {
    late.disconnect();
    clearTimeout(timer);
    for (const t of BUSY) removeEventListener(t, stop);
  };
  // After the page has rendered and the browser has restored what it could of the scroll.
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      if (settle(left)) return;
      late.observe(document.body, { childList: true, subtree: true });
      timer = window.setTimeout(stop, PATIENCE_MS);
      for (const t of BUSY) addEventListener(t, stop, { passive: true });
    });
  });
  return () => {
    cancelAnimationFrame(frame);
    stop();
  };
}

/**
 * Focus across pages (Motion Guide, "How pages hand over"). Following a link, focus moves to the new
 * page's heading, or to the heading of the part the link names (`#how-long`), so a screen reader starts
 * where the eye does. Back, and any link marked `data-back`, returns to the actual origin: the same
 * link, at the same scroll.
 */
export function ReturnFocus() {
  const path = usePathname();
  const [back] = useState(wayBack);
  /** The page focus was last settled for: a render of the same page (or its first load) moves nothing. */
  const settled = useRef<string | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.target || e.defaultPrevented)
        return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      const url = new URL(a.href, location.href);
      if (
        url.origin !== location.origin ||
        (url.pathname === location.pathname && url.search === location.search)
      )
        return;
      leavePage(a);
      back.leadsTo(a.hasAttribute("data-back") ? url.pathname : null);
    };
    const onPop = () => back.leadsTo(location.pathname);
    document.addEventListener("click", onClick, true);
    addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      removeEventListener("popstate", onPop);
    };
  }, [back]);

  useEffect(() => {
    const firstLoad = settled.current === null;
    if (settled.current === path) return;
    settled.current = path;
    if (firstLoad) return;
    const left = back.arrived(path, location.pathname) ? howLeft() : null;
    if (left) return restore(left);
    // A new page, at the scroll Next.js set.
    const id = requestAnimationFrame(focusHeading);
    return () => cancelAnimationFrame(id);
  }, [path, back]);

  return null;
}
