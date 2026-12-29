import { z } from "zod";

/**
 * The prediction gate (Unseen 2.0, neuro rules). Before the app tells an answer, the student guesses
 * it. A guess, even a wrong one, makes the true answer easier to keep: the generation effect
 * (Slamecka and Graf 1978) and the pretesting effect (Richland, Kornell and Kao 2009).
 *
 * Each item moves through: asked, then predicted or skipped, then revealed. The truth is only
 * revealed after a prediction, or after a skip that the rules allow: a student may skip only after
 * hearing `skipAfterHints` hints, so a skip is a real attempt, never a shortcut. After the reveal a
 * later recall check can be stored, and summary() compares recall with the first guess: that
 * difference is the retention delta.
 */

const ItemId = z.string().min(1).max(120);
const NumericItem = z.object({ id: ItemId, kind: z.literal("numeric"), truth: z.number().finite(), tolerance: z.number().finite().nonnegative() });
const ChoiceItem = z.object({ id: ItemId, kind: z.literal("choice"), truth: z.string().min(1).max(200), options: z.array(z.string().min(1).max(200)).min(2).max(12) });
export const PredictionItemSchema = z.discriminatedUnion("kind", [NumericItem, ChoiceItem]).refine((i) => i.kind !== "choice" || i.options.includes(i.truth), {
  message: "The truth must be one of the options.",
});
export type PredictionItem = z.infer<typeof PredictionItemSchema>;

export type PredictionStage = "asked" | "predicted" | "skipped" | "revealed";

const Answer = z.union([z.number().finite(), z.string().min(1).max(200)]);

const Outcome = z.object({
  prediction: Answer.nullable(),
  truth: Answer,
  /** Numeric: the absolute difference. Choice: 0 when right, 1 when wrong. Null when skipped. */
  error: z.number().nonnegative().nullable(),
  withinTolerance: z.boolean(),
});
export type PredictionOutcome = z.infer<typeof Outcome>;

const Entry = z.object({
  item: PredictionItemSchema,
  stage: z.enum(["asked", "predicted", "skipped", "revealed"]),
  hints: z.number().int().nonnegative(),
  prediction: Answer.nullable(),
  skipped: z.boolean(),
  outcome: Outcome.nullable(),
  recall: Outcome.nullable(),
});
type Entry = z.infer<typeof Entry>;

export const PredictionStateSchema = z.object({
  skipAfterHints: z.number().int().min(0).max(10),
  entries: z.array(Entry).max(500),
});
export type PredictionState = z.infer<typeof PredictionStateSchema>;

export type GateResult<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface PredictionSummary {
  items: number;
  predicted: number;
  skipped: number;
  revealed: number;
  /** Share of predictions inside the tolerance, 0 to 1. Null with no predictions. */
  predictionHitRate: number | null;
  /** Mean relative error of numeric predictions (error over the size of the truth, at least 1). */
  meanNumericError: number | null;
  recalled: number;
  /** Share of recall checks inside the tolerance. */
  recallHitRate: number | null;
  /**
   * Recall hit rate minus prediction hit rate, over the items that have both. Above 0 means the
   * student kept more than they first guessed. Skipped items count as a missed first guess.
   */
  retentionDelta: number | null;
}

function judge(item: PredictionItem, answer: number | string | null): PredictionOutcome {
  if (answer === null) return { prediction: null, truth: item.truth, error: null, withinTolerance: false };
  if (item.kind === "numeric") {
    const value = typeof answer === "number" ? answer : Number(answer);
    if (!Number.isFinite(value)) return { prediction: answer, truth: item.truth, error: null, withinTolerance: false };
    const error = Math.abs(value - item.truth);
    return { prediction: value, truth: item.truth, error, withinTolerance: error <= item.tolerance + 1e-12 };
  }
  const text = String(answer).trim().toLowerCase();
  const right = text === item.truth.trim().toLowerCase();
  return { prediction: String(answer), truth: item.truth, error: right ? 0 : 1, withinTolerance: right };
}

const rate = (xs: boolean[]) => (xs.length ? xs.filter(Boolean).length / xs.length : null);

export class PredictionGate {
  private readonly skipAfterHints: number;
  private readonly entries = new Map<string, Entry>();

  constructor(opts: { skipAfterHints?: number; state?: unknown } = {}) {
    const saved = opts.state === undefined ? undefined : PredictionStateSchema.parse(opts.state);
    this.skipAfterHints = opts.skipAfterHints ?? saved?.skipAfterHints ?? 2;
    for (const e of saved?.entries ?? []) this.entries.set(e.item.id, structuredClone(e));
  }

  /** Ask a new item. Asking the same id again starts it over. */
  ask(item: PredictionItem): PredictionStage {
    const parsed = PredictionItemSchema.parse(item);
    this.entries.set(parsed.id, { item: parsed, stage: "asked", hints: 0, prediction: null, skipped: false, outcome: null, recall: null });
    return "asked";
  }

  stage(id: string): PredictionStage | null {
    return this.entries.get(id)?.stage ?? null;
  }

  /** The student heard one more hint. Returns how many hints so far. */
  hint(id: string): GateResult<number> {
    const e = this.entries.get(id);
    if (!e) return { ok: false, reason: "No such question." };
    if (e.stage !== "asked") return { ok: false, reason: "Hints are only for an open question." };
    e.hints += 1;
    return { ok: true, value: e.hints };
  }

  /** Store the student's guess. A second guess before the reveal replaces the first. */
  predict(id: string, answer: number | string): GateResult<PredictionStage> {
    const e = this.entries.get(id);
    if (!e) return { ok: false, reason: "No such question." };
    if (e.stage === "revealed") return { ok: false, reason: "The answer was already told." };
    const parsed = Answer.safeParse(typeof answer === "string" ? answer.trim() : answer);
    if (!parsed.success) return { ok: false, reason: "Say a number or one of the choices." };
    e.prediction = parsed.data;
    e.skipped = false;
    e.stage = "predicted";
    return { ok: true, value: e.stage };
  }

  /** Skip without a guess. Allowed only after enough hints. */
  skip(id: string): GateResult<PredictionStage> {
    const e = this.entries.get(id);
    if (!e) return { ok: false, reason: "No such question." };
    if (e.stage !== "asked") return { ok: false, reason: "Only an open question can be skipped." };
    if (e.hints < this.skipAfterHints) {
      const left = this.skipAfterHints - e.hints;
      return { ok: false, reason: `Have a guess first, or hear ${left} more hint${left === 1 ? "" : "s"}.` };
    }
    e.skipped = true;
    e.stage = "skipped";
    return { ok: true, value: e.stage };
  }

  /** Tell the truth. Refused until a guess or an allowed skip. */
  reveal(id: string): GateResult<PredictionOutcome> {
    const e = this.entries.get(id);
    if (!e) return { ok: false, reason: "No such question." };
    if (e.stage === "asked") return { ok: false, reason: "Have a guess first. Any guess helps you remember." };
    if (e.stage === "revealed" && e.outcome) return { ok: true, value: e.outcome };
    e.outcome = judge(e.item, e.skipped ? null : e.prediction);
    e.stage = "revealed";
    return { ok: true, value: e.outcome };
  }

  /** A later check of the same item, after the reveal. */
  recall(id: string, answer: number | string): GateResult<PredictionOutcome> {
    const e = this.entries.get(id);
    if (!e) return { ok: false, reason: "No such question." };
    if (e.stage !== "revealed") return { ok: false, reason: "A recall check comes after the answer was told." };
    const parsed = Answer.safeParse(typeof answer === "string" ? answer.trim() : answer);
    if (!parsed.success) return { ok: false, reason: "Say a number or one of the choices." };
    e.recall = judge(e.item, parsed.data);
    return { ok: true, value: e.recall };
  }

  summary(): PredictionSummary {
    const all = [...this.entries.values()];
    const revealed = all.filter((e) => e.outcome);
    const guessed = revealed.filter((e) => !e.skipped);
    const numeric = guessed.filter((e) => e.item.kind === "numeric" && e.outcome?.error !== null && e.outcome?.error !== undefined);
    const recalled = all.filter((e) => e.recall);
    const both = recalled.filter((e) => e.outcome);
    const firstRate = rate(both.map((e) => e.outcome?.withinTolerance ?? false));
    const recallRateBoth = rate(both.map((e) => e.recall?.withinTolerance ?? false));
    return {
      items: all.length,
      predicted: all.filter((e) => e.prediction !== null && !e.skipped).length,
      skipped: all.filter((e) => e.skipped).length,
      revealed: revealed.length,
      predictionHitRate: rate(guessed.map((e) => e.outcome?.withinTolerance ?? false)),
      meanNumericError: numeric.length
        ? numeric.reduce((s, e) => s + (e.outcome?.error ?? 0) / Math.max(1, Math.abs(e.item.truth as number)), 0) / numeric.length
        : null,
      recalled: recalled.length,
      recallHitRate: rate(recalled.map((e) => e.recall?.withinTolerance ?? false)),
      retentionDelta: firstRate === null || recallRateBoth === null ? null : recallRateBoth - firstRate,
    };
  }

  toJSON(): PredictionState {
    return { skipAfterHints: this.skipAfterHints, entries: [...this.entries.values()].map((e) => structuredClone(e)) };
  }

  static fromJSON(json: unknown): PredictionGate {
    return new PredictionGate({ state: json });
  }
}
