import "server-only";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { S3Client } from "@aws-sdk/client-s3";

/**
 * Shared AWS clients. On Amplify the credentials come from the environment's least-privilege
 * role (infra/environment.yaml); locally from the developer's AWS profile.
 */

export const region = () => process.env.UNSEEN_REGION ?? process.env.AWS_REGION ?? "us-east-1";

let bedrock: BedrockRuntimeClient | undefined;
let s3: S3Client | undefined;

export function bedrockClient(): BedrockRuntimeClient {
  // Adaptive retries back off on ThrottlingException (amazon-bedrock skill guidance).
  bedrock ??= new BedrockRuntimeClient({ region: region(), maxAttempts: 3, retryMode: "adaptive" });
  return bedrock;
}

export function s3Client(): S3Client {
  s3 ??= new S3Client({ region: region() });
  return s3;
}

export function mediaBucket(): string {
  const bucket = process.env.UNSEEN_MEDIA_BUCKET;
  if (!bucket) throw new Error("UNSEEN_MEDIA_BUCKET is not set");
  return bucket;
}

export const models = {
  extract: () => process.env.UNSEEN_MODEL_EXTRACT ?? "us.anthropic.claude-sonnet-4-6",
  verify: () => process.env.UNSEEN_MODEL_VERIFY ?? "us.amazon.nova-2-lite-v1:0",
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
