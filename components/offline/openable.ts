import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import type { DocSource } from "@/components/lab/source";
import { AUDIO_CACHE, listTours, type SavedTour } from "./tourCache";

/**
 * Whether a saved tour really opens with no connection, and where. A tour opens on a page, about a
 * diagram: the page has to be kept by the worker, and the diagram has to be known without a server.
 */

/** Explore, showing a diagram handed to it in this tab (`components/lab/localDoc.ts`). */
export const HANDED_OVER = "/explore?local=1";

/**
 * Where a diagram opens again. It follows from the diagram and not from the page it was met on, so a tour
 * saved from a shared link or in a live class opens too. A diagram made from equations has no address of
 * its own: Explore is handed the copy.
 */
export function addressOf(source: DocSource): string {
  if (source.kind === "equation") return HANDED_OVER;
  const id = encodeURIComponent(source.id);
  if (source.kind === "topic") return `/learn/${id}`;
  return `/explore?${source.kind === "library" ? "diagram" : source.kind}=${id}`;
}

const pageAndQuery = ({ href = "" }: SavedTour): [string, string] => {
  const [page = "", query = ""] = href.split("?");
  return [page, query];
};

/** The page a tour opens on. Empty for a tour saved before its address was kept. */
export const pageOf = (tour: SavedTour): string => pageAndQuery(tour)[0];

/** The address of a tour itself: its diagram's, asking for this copy and no other voice's. */
export const tourHref = ({ href = "", key }: SavedTour): string =>
  `${href}${href.includes("?") ? "&" : "?"}tour=${key}`;

/** The key of the saved tour an address asks for, or null. */
export const askedTour = (search: string): string | null =>
  new URLSearchParams(search).get("tour");

/** The diagram kept with a tour. It may be older than this version of the site, so it is checked first. */
export function keptDoc(tour: SavedTour): TactileDoc | null {
  const parsed = parseTactileDoc(tour.doc);
  return parsed.ok ? parsed.doc : null;
}

/** Which diagram an Explore address names, in the order Explore reads it. Null when it names none. */
function diagramNamed(query: string): string | null {
  const q = new URLSearchParams(query);
  for (const kind of ["job", "diagram", "preset"]) {
    const id = q.get(kind);
    if (id) return `${kind}:${id}`;
  }
  return null;
}

/** What a saved tour still lacks before it opens with no connection. Null when it opens. */
export function lacking(
  tour: SavedTour,
  pages: ReadonlyMap<string, unknown>,
): "diagram" | "page" | null {
  const [page, query] = pageAndQuery(tour);
  // A lesson holds its own diagram, and Explore holds the built-in ones.
  const inThePage =
    page.startsWith("/learn/") || diagramNamed(query)?.startsWith("preset:");
  if (!inThePage && !keptDoc(tour)) return "diagram";
  return pages.has(page) ? null : "page";
}

/**
 * The diagram kept with a saved tour of this Explore address (`?diagram=<id>` or `?job=<id>`), or null
 * when no tour of it was saved. Explore asks for it when the diagram cannot be fetched.
 */
export async function savedDocFor(query: string): Promise<TactileDoc | null> {
  const wanted = diagramNamed(query);
  if (!wanted || typeof caches === "undefined") return null;
  const tours = await caches
    .open(AUDIO_CACHE)
    .then(listTours)
    .catch(() => []);
  for (const tour of tours) {
    const [page, kept] = pageAndQuery(tour);
    const doc =
      page === "/explore" && diagramNamed(kept) === wanted && keptDoc(tour);
    if (doc) return doc;
  }
  return null;
}
