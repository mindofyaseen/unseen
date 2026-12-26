import "server-only";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { S3Client } from "@aws-sdk/client-s3";
import { ApiError } from "./errors";

/**
 * Shared AWS clients. On Amplify the credentials come from the environment's least-privilege
 * role (infra/environment.yaml); locally from the developer's AWS profile.
 */

export const region = () => process.env.UNSEEN_REGION ?? process.env.AWS_REGION ?? "us-east-1";

/** S3 and Polly answer in well under a second. A connection that hangs must not use up the request's time. */
export const QUICK_CALLS = { maxAttempts: 2, requestHandler: { connectionTimeout: 2_000, requestTimeout: 8_000, throwOnRequestTimeout: true } };

let bedrock: BedrockRuntimeClient | undefined;
let s3: S3Client | undefined;

export function bedrockClient(): BedrockRuntimeClient {
  // Every call has its own deadline (converse.ts), and a model that stays busy is followed by the next
  // one in its chain. The adaptive retry mode is wrong here: it slows down all models when one is busy.
  bedrock ??= new BedrockRuntimeClient({ region: region(), maxAttempts: 2, retryMode: "standard" });
  return bedrock;
}

export function s3Client(): S3Client {
  s3 ??= new S3Client({ region: region(), ...QUICK_CALLS });
  return s3;
}

export function mediaBucket(): string {
  const bucket = process.env.UNSEEN_MEDIA_BUCKET;
  if (!bucket) throw new ApiError(503, "unavailable");
  return bucket;
}

/** "a, b ,c" to ["a", "b", "c"]: an environment variable holds an ordered model chain. */
export function parseChain(value: string | undefined, fallback: string[]): string[] {
  const list = (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? [...new Set(list)] : fallback;
}

/**
 * Ordered model chains (WA-3). The first model is the primary; later ones are used only on a
 * transient failure. Set as comma lists in UNSEEN_MODEL_EXTRACT and UNSEEN_MODEL_VERIFY.
 */
export const models = {
  extract: () => parseChain(process.env.UNSEEN_MODEL_EXTRACT, ["qwen.qwen3-vl-235b-a22b", "us.amazon.nova-2-lite-v1:0"]),
  verify: () => parseChain(process.env.UNSEEN_MODEL_VERIFY, ["us.amazon.nova-2-lite-v1:0", "qwen.qwen3-vl-235b-a22b"]),
};

/**
 * Estimated list prices in USD per million tokens, used for the budget circuit breaker.
 * Estimates only: confirm on https://aws.amazon.com/bedrock/pricing/ and keep conservative.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  "anthropic.claude-sonnet-4-6": { input: 3, output: 15 },
  "amazon.nova-2-lite": { input: 0.35, output: 2.8 },
  "amazon.nova-pro": { input: 0.8, output: 3.2 },
  "qwen.qwen3-vl": { input: 0.6, output: 2.4 },
};

/** Cost of one call in micro-dollars (1e-6 USD), rounded up. Unknown models use the highest price. */
export function costMicros(modelId: string, inputTokens: number, outputTokens: number): number {
  const key = Object.keys(PRICES).find((k) => modelId.includes(k));
  const price = key ? PRICES[key]! : { input: 15, output: 75 };
  return Math.ceil(inputTokens * price.input + outputTokens * price.output);
}
