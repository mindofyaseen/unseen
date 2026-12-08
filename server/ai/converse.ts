import "server-only";
import { ConverseCommand, type ConverseCommandInput, type ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { bedrockClient, costMicros } from "../aws";

export { parseChain } from "../aws";

/**
 * Every Bedrock call goes through here (WA-3, WA-4).
 *
 * - Model chain: the step's models are tried in order. Only a transient failure (throttling, a
 *   model or service timeout, a temporary service fault, or our own deadline) moves to the next
 *   model; validation and access errors fail at once, because another model would not fix them.
 * - One JSON log line per call with jobId, step, modelId, latencyMs, tokens, cost, outcome and
 *   attempt, for CloudWatch Logs Insights (queries in docs/WELL_ARCHITECTED.md).
 */

const TRANSIENT = ["AbortError", "TimeoutError", "ThrottlingException", "ModelTimeoutException", "ServiceUnavailableException", "InternalServerException", "ModelNotReadyException"];

/** Errors worth retrying or falling back on (amazon-bedrock skill guidance). */
export function isTransient(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name ?? "";
  return TRANSIENT.includes(name);
}

export type Outcome = "ok" | "transient_error" | "error";

export interface CallLog {
  msg: "bedrock call";
  jobId: string | null;
  step: string;
  modelId: string;
  attempt: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  outcome: Outcome;
  error?: string;
}

export type Sender = (input: ConverseCommandInput, signal: AbortSignal) => Promise<ConverseCommandOutput>;

const defaultSend: Sender = (input, signal) => bedrockClient().send(new ConverseCommand(input), { abortSignal: signal });

export interface CallResult {
  response: ConverseCommandOutput;
  modelId: string;
  /** Index in the chain of the model that answered: above 0 means a fallback model was used. */
  chainIndex: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
}

export interface CallOptions {
  step: string;
  jobId?: string | null;
  chain: string[];
  /** Builds the request for one model. */
  build: (modelId: string) => ConverseCommandInput;
  /** Epoch ms by which the call must finish. */
  deadline: number;
  /** Do not start a model with less time than this left. Default 5 seconds. */
  minTimeMs?: number;
  /** Which logical attempt of the step this is (a repair round is attempt 2). */
  attempt?: number;
  send?: Sender;
  log?: (line: CallLog) => void;
}

const defaultLog = (line: CallLog) => (line.outcome === "ok" ? console.log(JSON.stringify(line)) : console.error(JSON.stringify(line)));

export async function converseWithFallback(options: CallOptions): Promise<CallResult> {
  const send = options.send ?? defaultSend;
  const log = options.log ?? defaultLog;
  const minTime = options.minTimeMs ?? 5_000;
  let lastError: unknown = new Error("No model in the chain");
  for (let i = 0; i < options.chain.length; i++) {
    const modelId = options.chain[i]!;
    const remaining = options.deadline - Date.now();
    if (remaining < minTime) {
      const timeout = new Error("Out of time before the next model");
      timeout.name = "TimeoutError";
      throw i === 0 ? timeout : lastError;
    }
    const t0 = Date.now();
    const base = { msg: "bedrock call" as const, jobId: options.jobId ?? null, step: options.step, modelId, attempt: options.attempt ?? 1 };
    try {
      const response = await send(options.build(modelId), AbortSignal.timeout(remaining));
      const inputTokens = response.usage?.inputTokens ?? 0;
      const outputTokens = response.usage?.outputTokens ?? 0;
      const cost = costMicros(modelId, inputTokens, outputTokens);
      log({ ...base, latencyMs: Date.now() - t0, inputTokens, outputTokens, costMicros: cost, outcome: "ok" });
      return { response, modelId, chainIndex: i, inputTokens, outputTokens, costMicros: cost };
    } catch (error) {
      const transient = isTransient(error);
      log({
        ...base,
        latencyMs: Date.now() - t0,
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 0,
        outcome: transient ? "transient_error" : "error",
        error: `${(error as { name?: string }).name ?? "Error"}: ${String((error as Error).message ?? error).slice(0, 200)}`,
      });
      if (!transient) throw error;
      lastError = error;
    }
  }
  throw lastError;
}
