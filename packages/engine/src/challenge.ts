import type { Landmark, LandmarkKind, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { curvesOf, sample, speakNumber, speakPlace } from "./analysis";
import { Explorer, type Command, type ExplorerOptions } from "./explorer";
import { DEFAULT_SONIFY, normalizedDistance, xToPan, yToFrequency, type SonifyConfig } from "./sonify";

/**
 * The 30 second Blindfold Challenge: find a landmark (for example the vertex of a parabola) by
 * sound alone, lock a guess, then see how close you were. Pure logic, no timers or audio.
 */

/**
 * Points along a function curve of the document (the one with `elementId`, else the first), for
 * playing the whole curve as one sweep, with these slider values or the document's own. Empty when the
 * document has no function curve.
 */
export function curvePoints(doc: TactileDoc, elementId?: string, n = 120, values?: Readonly<Record<string, number>>): Vec2[] {
  const curves = curvesOf(doc, values);
  const curve = curves.find((c) => c.id === elementId) ?? curves[0];
  return curve ? sample(curve.f, curve.a, curve.b, n).filter(([, y]) => Number.isFinite(y)) : [];
}

export interface ChallengeSpec {
  /** Which landmark kind to find. Any one of that kind on the diagram counts. */
  target: LandmarkKind;
  /** The target in the prompt's own words, for the summary: "lowest point". */
  name: string;
  /** Prompt read aloud when the challenge starts. */
  prompt: string;
  /** Seconds allowed. The UI enforces the clock; scoring only records the time. */
  timeLimitSec: number;
}

export interface ChallengeResult {
  diagramId: string;
  /** The landmark the guess came nearest to. */
  target: Landmark;
  guess: Vec2;
  /** Distance from the guess to the target as a fraction of the plot diagonal. */
  errorRatio: number;
  /** 0 to 100. */
  score: number;
  durationMs: number;
  rating: "perfect" | "great" | "good" | "close" | "keep-trying";
  /** What to say when the blindfold lifts. The score is not in it. */
  summary: string;
  /** Where the cursor went during the run, in order, at most TRAIL_LIMIT points. */
  trail: Vec2[];
}

/** Most points kept in a trail. Older points are thinned, so the whole run is still covered. */
export const TRAIL_LIMIT = 600;

/** One step of a path played as sound: the same pitch and pan mapping the explorer uses. */
export interface PathTone {
  hz: number;
  pan: number;
}

/** Turn points into tones, skipping points with no height (outside the curve's domain). */
export function pathTones(points: readonly Vec2[], space: TactileDoc["space"], cfg: SonifyConfig = DEFAULT_SONIFY): PathTone[] {
  return points.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => ({ hz: yToFrequency(p[1], space, cfg).hz, pan: xToPan(p[0], space, cfg) }));
}

/** A guess within 1 percent of the diagonal is perfect; past 20 percent scores zero. */
export function scoreFromError(errorRatio: number): number {
  const perfect = 0.01;
  const zero = 0.2;
  if (errorRatio <= perfect) return 100;
  if (errorRatio >= zero) return 0;
  const t = (errorRatio - perfect) / (zero - perfect);
  return Math.round(100 * (1 - t) ** 1.5);
}

export function ratingFor(score: number): ChallengeResult["rating"] {
  if (score >= 95) return "perfect";
  if (score >= 80) return "great";
  if (score >= 60) return "good";
  if (score >= 30) return "close";
  return "keep-trying";
}

const PRAISE: Record<ChallengeResult["rating"], string> = {
  perfect: "Perfect. You found it without seeing anything.",
  great: "Great job. You were very close.",
  good: "Good. You were close.",
  close: "Close.",
  "keep-trying": "Keep trying.",
};

/** Commands a round refuses. */
const REFUSED: ReadonlySet<Command["type"]> = new Set(["nextLandmark", "prevLandmark", "describe", "setMode", "toggleMode"]);

/** One spoken sentence about a trail: how far it ranged and how often it turned. */
export function describeTrail(trail: readonly Vec2[]): string {
  const xs = trail.map((p) => p[0]).filter(Number.isFinite);
  if (xs.length < 2) return "You did not move, so your guess was the starting point.";
  let turns = 0;
  let dir = 0;
  for (let i = 1; i < xs.length; i++) {
    const d = Math.sign(xs[i]! - xs[i - 1]!);
    if (d && dir && d !== dir) turns++;
    if (d) dir = d;
  }
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const turned = turns === 0 ? "without turning back" : turns === 1 ? "and turned back once" : `and turned back ${turns} times`;
  return `You searched from x equals ${speakNumber(lo)} to x equals ${speakNumber(hi)}, ${turned}.`;
}

export class BlindfoldChallenge {
  readonly explorer: Explorer;
  /** Every landmark that counts: two waves can meet twice, and either meeting is right. */
  private readonly targets: readonly Landmark[];
  private startedAt: number | null = null;
  private result: ChallengeResult | null = null;
  private points: Vec2[] = [];
  private stopTrail: (() => void) | null = null;

  constructor(
    readonly doc: TactileDoc,
    readonly spec: ChallengeSpec,
    options: Omit<ExplorerOptions, "announceLandmarks"> = {},
  ) {
    // Landmarks are never announced: finding them is the whole game.
    this.explorer = new Explorer(doc, { ...options, announceLandmarks: false, mode: options.mode ?? "trace" });
    this.targets = this.explorer.landmarks.filter((lm) => lm.kind === spec.target);
    if (!this.targets.length) throw new Error(`Challenge diagram "${doc.id}" has no ${spec.target} landmark`);
  }

  private offFrom(target: Landmark): number {
    const at = this.explorer.position;
    return Number.isFinite(at[1]) ? normalizedDistance(at, target.at, this.doc.space) : 1;
  }

  /** The target nearest to the point now, and to the guess once it is locked. */
  get target(): Landmark {
    return this.result?.target ?? this.targets.reduce((a, b) => (this.offFrom(b) < this.offFrom(a) ? b : a));
  }

  /** Start the clock. `now` is injectable for tests. */
  start(now: number = Date.now()): void {
    this.startedAt = now;
    this.result = null;
    this.stopTrail?.();
    this.explorer.command({ type: "home" });
    this.points = [this.explorer.position];
    this.stopTrail = this.explorer.on("cursor", (c) => this.record(c.at));
  }

  private record(at: Vec2): void {
    const last = this.points[this.points.length - 1];
    if (last && last[0] === at[0] && last[1] === at[1]) return;
    this.points.push([at[0], at[1]]);
    // Thin evenly: keep every other point, always keeping the newest.
    if (this.points.length > TRAIL_LIMIT) this.points = this.points.filter((_, i, all) => i % 2 === 0 || i === all.length - 1);
  }

  /**
   * Run an explorer command, refusing the ones that would give the answer away (jumping to a landmark
   * and the description, which can name the target) and a change of mode, because the round is played
   * along the curves. Returns false when refused.
   */
  command(cmd: Command): boolean {
    if (this.result || REFUSED.has(cmd.type)) {
      if (!this.result) this.explorer.announce("Not in the challenge. Find it by listening.", "assertive");
      return false;
    }
    this.explorer.command(cmd);
    return true;
  }

  /** The path so far. */
  get trail(): readonly Vec2[] {
    return this.points;
  }

  /**
   * Points along the curve the target lies on, left to right, for the reveal sweep. Where two curves
   * meet it is the one the guess was made on.
   */
  targetCurve(n = 120): Vec2[] {
    const on = this.target.on ?? [];
    return curvePoints(this.doc, on.find((id) => id === this.explorer.focusedElementId) ?? on[0], n, this.explorer.params);
  }

  get started(): boolean {
    return this.startedAt !== null;
  }

  get finished(): ChallengeResult | null {
    return this.result;
  }

  /** Lock the guess at the current cursor position. */
  lock(now: number = Date.now()): ChallengeResult {
    if (this.result) return this.result;
    this.stopTrail?.();
    this.stopTrail = null;
    const guess = this.explorer.position;
    const target = this.target;
    const errorRatio = this.offFrom(target);
    const score = scoreFromError(errorRatio);
    const rating = ratingFor(score);
    const durationMs = Math.max(0, now - (this.startedAt ?? now));
    this.result = {
      diagramId: this.doc.id,
      target,
      guess,
      errorRatio,
      score,
      durationMs,
      rating,
      trail: this.points.slice(),
      summary: `${PRAISE[rating]} The ${this.spec.name} is at ${speakPlace(target.at, this.doc.space)}. You chose ${speakPlace(guess, this.doc.space)}.`,
    };
    return this.result;
  }
}

export const DEFAULT_CHALLENGES: Record<string, ChallengeSpec> = {
  "fixture-parabola": {
    target: "vertex",
    name: "lowest point",
    prompt: "Find the lowest point of the curve. Use left and right arrows and listen: lower pitch means lower on the graph. Press Space when you think you are there.",
    timeLimitSec: 30,
  },
  "fixture-sine-cosine": {
    target: "intersection",
    name: "meeting point",
    prompt: "Two waves play, one at a time. Press up or down to switch waves. Find where they meet, then press Space.",
    timeLimitSec: 45,
  },
};
