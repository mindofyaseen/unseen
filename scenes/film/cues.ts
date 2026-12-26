import type { SoundId } from "@unseen/engine";
import { W, handAt, pointXAt, risenAt } from "./director";

/**
 * The film with Sound on (PLAN 5b): what is heard, as functions of the scroll like the picture. Every
 * sound means here what it means everywhere else in Unseen, and none comes without something to see.
 */

/** One sound of the film: when it rings on the film's clock, which one it is and from where, -1 left to 1 right. */
export interface FilmCue {
  at: number;
  /** One of the engine's sounds, or the orange point's own note. */
  sound: SoundId | "note";
  pan: number;
}

/** The cues passed when the film goes forward from one moment to the next. */
export const cuesPassed = (
  cues: readonly FilmCue[],
  from: number,
  to: number,
): FilmCue[] => cues.filter((c) => c.at > from && c.at <= to);

/**
 * The film's running note, as a place on the parabola and how loud it is: the point's on its way down, the
 * light's on its way up the other arm, and quieter the hand's on the ridge. Between them it rests.
 */
export function noteAt(
  p: number,
  held: number | null = null,
): { x: number; gain: number } | null {
  if (p <= W.listen[1]) return { x: pointXAt(p, held), gain: 0.8 };
  if (p >= W.rise[0] && p <= W.rise[1]) return { x: risenAt(p), gain: 0.8 };
  if (p >= W.hand[0] && p <= W.hand[1]) return { x: handAt(p).x, gain: 0.45 };
  return null;
}

/** Where the note crosses the axis between two places: the roots of the film's parabola. */
export const rootsCrossed = (from: number, to: number): number[] =>
  [-2, 2].filter((root) => (from - root) * (to - root) < 0);

/**
 * A longer step than this between two frames is a jump to another place, not scrolling. A machine that
 * draws slowly takes longer steps: they count as scrolling up to a quarter of the film a second.
 */
const JUMP = 0.03;
const FASTEST = 0.25 / 1000;
const SLOWEST_FRAME_MS = 400;
/** A page that has not moved for so long, in milliseconds, has come to rest. */
const REST_MS = 150;

/**
 * Tells what a visitor hears from what the page does: only scrolling forward sounds. Going back, standing
 * still and jumping are silent, and so is the way to a chapter whose link was followed (`travel`), until
 * the page has come to rest there.
 */
export function filmListener() {
  let at = Number.NaN;
  let movedAt = 0;
  let travelling = false;
  return {
    /** The page goes somewhere by itself from now on. */
    travel(now: number): void {
      travelling = true;
      movedAt = now;
    },
    /** Nothing is heard until the next step has shown where the film is. */
    forget(): void {
      at = Number.NaN;
    },
    /** The film's clock has reached `clock`: the stretch that was heard, or null. */
    step(clock: number, now: number): [number, number] | null {
      const from = at;
      const waited = now - movedAt;
      at = clock;
      if (waited > REST_MS) travelling = false;
      if (clock !== from) movedAt = now;
      const by = clock - from;
      const most = Math.max(JUMP, FASTEST * Math.min(waited, SLOWEST_FRAME_MS));
      return !travelling && by > 0 && by <= most ? [from, clock] : null;
    },
  };
}
