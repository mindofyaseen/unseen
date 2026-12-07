import type { Landmark, LandmarkKind, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { speakPoint } from "./analysis";
import { Explorer, type ExplorerOptions } from "./explorer";
import { normalizedDistance } from "./sonify";

/**
 * The 30 second Blindfold Challenge: find a landmark (for example the vertex of a parabola) by
 * sound alone, lock a guess, then see how close you were. Pure logic, no timers or audio.
 */

export interface ChallengeSpec {
  /** Which landmark kind to find. */
  target: LandmarkKind;
  /** Prompt read aloud when the challenge starts. */
  prompt: string;
  /** Seconds allowed. The UI enforces the clock; scoring only records the time. */
  timeLimitSec: number;
}

export interface ChallengeResult {
  diagramId: string;
  target: Landmark;
  guess: Vec2;
  /** Distance from the guess to the target as a fraction of the plot diagonal. */
  errorRatio: number;
  /** 0 to 100. */
  score: number;
  durationMs: number;
  rating: "perfect" | "great" | "good" | "close" | "keep-trying";
  /** What to say when the blindfold lifts. */
  summary: string;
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
  perfect: "Perfect. You found it exactly, without seeing anything.",
  great: "Great job. You were very close.",
  good: "Good. You were close.",
  close: "Close. Listen for where the pitch is lowest.",
  "keep-trying": "Keep trying. Follow the pitch down to its lowest point.",
};

export class BlindfoldChallenge {
  readonly explorer: Explorer;
  readonly target: Landmark;
  private startedAt: number | null = null;
  private result: ChallengeResult | null = null;

  constructor(
    readonly doc: TactileDoc,
    readonly spec: ChallengeSpec,
    options: Omit<ExplorerOptions, "announceLandmarks"> = {},
  ) {
    // Landmarks are never announced: finding them is the whole game.
    this.explorer = new Explorer(doc, { ...options, announceLandmarks: false, mode: options.mode ?? "trace" });
    const target = this.explorer.landmarks.find((lm) => lm.kind === spec.target);
    if (!target) throw new Error(`Challenge diagram "${doc.id}" has no ${spec.target} landmark`);
    this.target = target;
  }

  /** Start the clock. `now` is injectable for tests. */
  start(now: number = Date.now()): void {
    this.startedAt = now;
    this.result = null;
    this.explorer.command({ type: "home" });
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
    const guess = this.explorer.position;
    const errorRatio = Number.isFinite(guess[1]) ? normalizedDistance(guess, this.target.at, this.doc.space) : 1;
    const score = scoreFromError(errorRatio);
    const rating = ratingFor(score);
    const durationMs = Math.max(0, now - (this.startedAt ?? now));
    this.result = {
      diagramId: this.doc.id,
      target: this.target,
      guess,
      errorRatio,
      score,
      durationMs,
      rating,
      summary: `${PRAISE[rating]} Score ${score} out of 100. The ${this.target.kind} is at ${speakPoint(this.target.at)}. You chose ${speakPoint(guess)}.`,
    };
    return this.result;
  }
}

export const DEFAULT_CHALLENGES: Record<string, ChallengeSpec> = {
  "fixture-parabola": {
    target: "vertex",
    prompt: "Find the lowest point of the curve. Use left and right arrows and listen: lower pitch means lower on the graph. Press Space when you think you are there.",
    timeLimitSec: 30,
  },
  "fixture-sine-cosine": {
    target: "intersection",
    prompt: "Two waves play, one at a time. Press up or down to switch waves. Find where they meet, then press Space.",
    timeLimitSec: 45,
  },
};
