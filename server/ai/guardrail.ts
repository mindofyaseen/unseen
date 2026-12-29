import "server-only";
import { ApplyGuardrailCommand, type GuardrailContentBlock } from "@aws-sdk/client-bedrock-runtime";
import { bedrockClient } from "../aws";
import { ApiError } from "../errors";
import { logLine } from "../log";

/**
 * Amazon Bedrock Guardrails through the standalone ApplyGuardrail API (amazon-bedrock skill,
 * mode 3): the app checks a student's question before any model sees it, and the answer plus the
 * diagram facts after, so contextual grounding can judge the answer against the diagram.
 * The guardrail lives in infra/environment.yaml; a numbered version is always pinned.
 */

export function guardrailConfig(): { id: string; version: string } | null {
  const id = process.env.UNSEEN_GUARDRAIL_ID;
  const version = process.env.UNSEEN_GUARDRAIL_VERSION;
  if (!id || !version || version === "DRAFT") return null;
  return { id, version };
}

export interface GuardResult {
  intervened: boolean;
  /** Intervened for anything other than masking personal details: do not use the text. */
  blocked: boolean;
  /** The text to use: the original, the masked text ({EMAIL}, {PHONE}), or the blocked message. */
  text: string;
  /** Why it intervened, by policy, with no content (safe to log). */
  reasons: string[];
  grounding?: number;
  relevance?: number;
}

type Applier = (
  input: { guardrailIdentifier: string; guardrailVersion: string; source: "INPUT" | "OUTPUT"; content: GuardrailContentBlock[] },
  signal: AbortSignal,
) => Promise<{
  action?: string;
  outputs?: { text?: string }[];
  assessments?: object[];
}>;

const defaultApply: Applier = (input, signal) => bedrockClient().send(new ApplyGuardrailCommand(input), { abortSignal: signal });

export interface GuardOptions {
  /** Epoch ms by which the caller needs the result. */
  deadline?: number;
  apply?: Applier;
}

/** Checks take 0.2 seconds, at most 1 on real logs. One that takes longer than this failed, and a failed check means no answer. */
const CHECK_MS = 5_000;

function reasonsOf(list: object[] | undefined): { reasons: string[]; grounding?: number; relevance?: number } {
  const reasons = new Set<string>();
  let grounding: number | undefined;
  let relevance: number | undefined;
  for (const a of (list ?? []) as Record<string, unknown>[]) {
    const content = (a.contentPolicy as { filters?: { type?: string; action?: string }[] } | undefined)?.filters ?? [];
    for (const f of content) if (f.action && f.action !== "NONE") reasons.add(`content:${f.type}:${f.action}`);
    const words = a.wordPolicy as { managedWordLists?: unknown[]; customWords?: unknown[] } | undefined;
    if (words?.managedWordLists?.length || words?.customWords?.length) reasons.add("words:BLOCKED");
    const pii = (a.sensitiveInformationPolicy as { piiEntities?: { type?: string; action?: string }[] } | undefined)?.piiEntities ?? [];
    for (const p of pii) if (p.action && p.action !== "NONE") reasons.add(`pii:${p.type}:${p.action}`);
    const ground = (a.contextualGroundingPolicy as { filters?: { type?: string; score?: number; action?: string }[] } | undefined)?.filters ?? [];
    for (const g of ground) {
      if (g.type === "GROUNDING") grounding = g.score;
      if (g.type === "RELEVANCE") relevance = g.score;
      if (g.action === "BLOCKED") reasons.add(`grounding:${g.type}:BLOCKED`);
    }
  }
  return { reasons: [...reasons], grounding, relevance };
}

/** Check a student's own words before a model sees them. */
export async function guardInput(text: string, step: string, options: GuardOptions = {}): Promise<GuardResult> {
  return run("INPUT", [{ text: { text } }], text, step, options);
}

/**
 * Check a model answer. With `groundingSource` (the diagram facts) and `query` (the question),
 * contextual grounding blocks an answer that is not supported by the diagram or off the question.
 */
export async function guardOutput(text: string, step: string, options: GuardOptions & { groundingSource?: string; query?: string } = {}): Promise<GuardResult> {
  const content: GuardrailContentBlock[] = [];
  if (options.groundingSource) content.push({ text: { text: options.groundingSource, qualifiers: ["grounding_source"] } });
  if (options.query) content.push({ text: { text: options.query, qualifiers: ["query"] } });
  content.push({ text: { text, qualifiers: ["guard_content"] } });
  return run("OUTPUT", content, text, step, options);
}

async function run(source: "INPUT" | "OUTPUT", content: GuardrailContentBlock[], original: string, step: string, { deadline = Infinity, apply = defaultApply }: GuardOptions): Promise<GuardResult> {
  const config = guardrailConfig();
  if (!config) throw new ApiError(503, "unavailable");
  const t0 = Date.now();
  const signal = AbortSignal.timeout(Math.max(1, Math.floor(Math.min(CHECK_MS, deadline - t0))));
  const res = await apply({ guardrailIdentifier: config.id, guardrailVersion: config.version, source, content }, signal);
  const intervened = res.action === "GUARDRAIL_INTERVENED";
  const info = reasonsOf(res.assessments);
  // One log line, never the text itself (students' words stay private).
  console.log(logLine({ msg: "guardrail", step, source, intervened, reasons: info.reasons, grounding: info.grounding, relevance: info.relevance, latencyMs: Date.now() - t0 }));
  const masked = res.outputs?.map((o) => o.text ?? "").join("") ?? "";
  // Masking personal details still gives usable text; any other intervention blocks it.
  const blocked = intervened && (info.reasons.length === 0 || info.reasons.some((r) => !r.endsWith(":ANONYMIZED")));
  return { intervened, blocked, text: intervened && masked ? masked : original, ...info };
}
