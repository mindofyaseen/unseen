import "server-only";
import { parseChain } from "../aws";

/**
 * The models the Cloud studio coach may call, in chain order (review finding L2).
 *
 * The chain is `UNSEEN_MODEL_COACH`, else `UNSEEN_MODEL_TUTOR`, else the ids below. A later model is
 * used only when the one before it has a temporary fault (see `converseWithFallback`). Prices are the
 * estimates in `PRICES` in server/aws.ts, which `costMicros` uses for the daily budget; the key says
 * which entry applies. Confirm them on https://aws.amazon.com/bedrock/pricing/.
 */

export interface ModelEntry {
  id: string;
  purpose: string;
  /** The key in `PRICES` (server/aws.ts) that `costMicros` matches for this id. */
  priceKey: string;
}

export const COACH_MODELS: readonly ModelEntry[] = [
  { id: "qwen.qwen3-vl-235b-a22b", purpose: "Primary coach model: answers, plans, build steps, fix verdicts and teach backs.", priceKey: "qwen.qwen3-vl" },
  { id: "us.amazon.nova-2-lite-v1:0", purpose: "Fallback when the primary model has a temporary fault.", priceKey: "amazon.nova-2-lite" },
];

/** The coach's ordered model chain. */
export const coachChain = (): string[] =>
  parseChain(
    process.env.UNSEEN_MODEL_COACH ?? process.env.UNSEEN_MODEL_TUTOR,
    COACH_MODELS.map((m) => m.id),
  );
