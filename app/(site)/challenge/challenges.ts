import {
  DEFAULT_CHALLENGES,
  presetById,
  type ChallengeSpec,
} from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";

export interface Challenge {
  id: string;
  /** What to find, said before the round. Never the answer. */
  find: string;
  /** The diagram's kind, without its equation or values. */
  kind: string;
  doc: TactileDoc;
  spec: ChallengeSpec;
}

const doc = (id: string): TactileDoc => {
  const p = presetById(id);
  if (!p) throw new Error(`missing preset ${id}`);
  return p.doc;
};

/**
 * The three challenges (PAGES.md, "Find by sound"): one target each, scored by how close the guess
 * is. The first two are the engine's own; the third finds the top of a ball's flight, a maximum on
 * the projectile preset, with the same rules.
 */
export const CHALLENGES: Challenge[] = [
  {
    id: "fixture-parabola",
    find: "the lowest point of a curve",
    kind: "A U-shaped curve",
    doc: doc("fixture-parabola"),
    spec: DEFAULT_CHALLENGES["fixture-parabola"]!,
  },
  {
    id: "fixture-sine-cosine",
    find: "where two waves meet",
    kind: "Two waves, one at a time",
    doc: doc("fixture-sine-cosine"),
    spec: DEFAULT_CHALLENGES["fixture-sine-cosine"]!,
  },
  {
    id: "preset-projectile",
    find: "the top of a ball's flight",
    kind: "The path of a thrown ball",
    doc: doc("preset-projectile"),
    spec: {
      target: "vertex",
      name: "highest point",
      prompt:
        "Find the highest point of the ball's flight. Use left and right arrows and listen: higher pitch means higher in the air. Press Space when you think you are there.",
      timeLimitSec: 45,
    },
  },
];
