/**
 * Point first: a long message as a short core said at once and the rest kept for "Say more". Pure,
 * so every panel of the studio splits its words the same way.
 */

/** The core holds at most this many words, unless a part name would be cut in half. */
export const POINT_WORDS = 6;
/** A message of this many words or fewer is short and is said whole. */
export const SHORT_WORDS = 12;
export const SAY_MORE = "Press Say more for the rest.";

export interface PointFirst {
  core: string;
  /** What "Say more" says. Empty when the core is the whole message. */
  rest: string;
}

const words = (t: string) => t.split(" ").filter(Boolean);
const bare = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/** A word that ends a clause: a full stop, a colon, a semicolon or a comma at its end. */
const ENDS = /[.!?;:,]$/;

/** Where the clip must end so that no part name that starts before `max` is cut in half. */
function clipEnd(list: string[], names: readonly string[], max: number): number {
  const said = list.map(bare);
  let end = max;
  for (const name of names) {
    const parts = words(name).map(bare).filter(Boolean);
    if (parts.length < 2) continue;
    for (let i = 0; i < max && i < said.length; i++) {
      const hit = parts.every((p, k) => said[i + k] === p);
      if (hit && i + parts.length > end) end = i + parts.length;
    }
  }
  return end;
}

/**
 * Split a message. The core is its first clause, clipped to `max` words without cutting a part
 * name. When the clause is whole, the rest is what follows it. When the clause had to be clipped,
 * the rest is the whole message, so nothing is heard as a broken half sentence.
 */
export function pointFirst(text: string, names: readonly string[] = [], max = POINT_WORDS): PointFirst {
  const all = text.replace(/\s+/g, " ").trim();
  if (words(all).length <= SHORT_WORDS) return { core: all, rest: "" };
  const every = words(all);
  // The first clause has at least two words.
  const stop = every.findIndex((w, i) => i > 0 && ENDS.test(w));
  const list = stop < 0 ? every : every.slice(0, stop + 1);
  if (list.length <= max) {
    const rest = every.slice(list.length).join(" ");
    return rest ? { core: list.join(" ").replace(/[.!?,;:]+$/, ""), rest } : { core: all, rest: "" };
  }
  const core = list.slice(0, clipEnd(list, names, max)).join(" ").replace(/[,;:]+$/, "");
  return { core, rest: all };
}

/** The words said first: the core and, when there is more, how to hear it. */
export function pointFirstWords(p: PointFirst): string {
  return p.rest ? `${p.core.replace(/[.!?,;:]+$/, "")}. ${SAY_MORE}` : p.core;
}
