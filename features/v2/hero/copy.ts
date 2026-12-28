/**
 * The top hero's words (Unseen 2.0), for the partner's 3D home page to use when it is ready. This
 * file changes no page by itself.
 *
 * The subheadline says "with no special hardware" rather than a price: the software is free, but a
 * 3D print, swell paper or an embosser still costs money (decision of 2026-12-28).
 */
export const HERO_COPY = {
  headline: "Feel the Visuals",
  subheadline: "AI can tell you what a graph looks like. Unseen lets you hear it, trace it, walk it, and hold it in your hands, with no special hardware.",
  /** One line for a screen reader before the 3D world, which is decorative. */
  spokenIntro: "Unseen. Feel the visuals: hear a graph, trace it, walk it and hold it in your hands, with no special hardware.",
} as const;

export type HeroCopy = typeof HERO_COPY;
