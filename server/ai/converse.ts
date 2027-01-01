import "server-only";
import { ConverseCommand, type ConverseCommandInput, type ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { bedrockClient, costMicros } from "../aws";
import { isTemporary } from "../errors";
import { spend } from "./budget";
import { logLine } from "../log";

/**
 * Every Bedrock call goes through here (WA-3, WA-4).
 *
 * - Model chain: the step's models are tried in order. A temporary fault (throttling, a timeout, the
 *   network, the service) or an answer the model could not form moves to the next model. Validation and
 *   access errors fail at once, because another model would not fix them.
 * - Every paid call is added to the day's budget, also when what follows fails.
 * - One JSON log line per call with jobId, step, modelId, latencyMs, tokens, cost, outcome, stopReason
 *   and attempt, for CloudWatch Logs Insights (queries in docs/WELL_ARCHITECTED.md).
 */

export type Outcome = "ok" | "malformed" | "transient_error" | "error";

export interface CallLog {
  msg: "bedrock call";
  jobId: string | null;
  step: string;
  modelId: string;
  attempt: number;
  /** The version id of the prompt the request used, when the caller gives one. */
  promptVersion?: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  outcome: Outcome;
  stopReason?: string;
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
  /** Of every paid call in the chain, not only the one that answered. */
  costMicros: number;
  /** The answer stopped at `maxTokens`, so its end is missing. */
  truncated: boolean;
}

export interface CallOptions {
  step: string;
  /** The photo job this call belongs to. */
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
  /** The version id of the prompt `build` uses, written to each log line. */
  promptVersion?: string;
  send?: Sender;
  log?: (line: CallLog) => void;
}

/** While another model follows, a model gets this share of the time that is left. One that hangs must not use up the turn of the next. */
const SHARE = 0.6;

const defaultLog = (line: CallLog) => (line.outcome === "ok" ? console.log(logLine(line)) : console.error(logLine(line)));

const named = (name: string, message: string) => Object.assign(new Error(message), { name });

export async function converseWithFallback(options: CallOptions): Promise<CallResult> {
  const { chain, send = defaultSend, log = defaultLog, minTimeMs = 5_000 } = options;
  let paid = 0;
  let failed: unknown = named("TimeoutError", "No time left for a model");
  for (const [i, modelId] of chain.entries()) {
    const left = options.deadline - Date.now();
    if (left < minTimeMs) break;
    const last = i === chain.length - 1;
    const time = !last && left * (1 - SHARE) >= minTimeMs ? left * SHARE : left;
    const started = Date.now();
    const line = { msg: "bedrock call" as const, jobId: options.jobId ?? null, step: options.step, modelId, attempt: options.attempt ?? 1, ...(options.promptVersion ? { promptVersion: options.promptVersion } : {}) };
    try {
      const response = await send(options.build(modelId), AbortSignal.timeout(Math.floor(time)));
      const inputTokens = response.usage?.inputTokens ?? 0;
      const outputTokens = response.usage?.outputTokens ?? 0;
      const cost = costMicros(modelId, inputTokens, outputTokens);
      const stopReason = response.stopReason;
      const malformed = !!stopReason?.startsWith("malformed");
      log({ ...line, latencyMs: Date.now() - started, inputTokens, outputTokens, costMicros: cost, outcome: malformed ? "malformed" : "ok", stopReason });
      await spend(cost, !!options.jobId);
      paid += cost;
      if (!malformed || last) return { response, modelId, chainIndex: i, inputTokens, outputTokens, costMicros: paid, truncated: stopReason === "max_tokens" };
      failed = named("ModelErrorException", "The model could not form its answer");
    } catch (error) {
      const temporary = isTemporary(error);
      const { name = "Error", message = "" } = error as Error;
      log({ ...line, latencyMs: Date.now() - started, inputTokens: 0, outputTokens: 0, costMicros: 0, outcome: temporary ? "transient_error" : "error", error: `${name}: ${message.slice(0, 200)}` });
      if (!temporary) throw error;
      failed = error;
    }
  }
  throw failed;
}
