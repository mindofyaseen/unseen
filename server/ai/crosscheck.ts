import "server-only";
import type { Tool } from "@aws-sdk/client-bedrock-runtime";
import { z } from "zod";
import { reviewQuestions, scoreReview, type ReviewOutcome } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { models } from "../aws";
import { converseWithFallback } from "./converse";
import type { ExtractUsage } from "./extract";

/**
 * Photo to Tactile, layer 3: blind review by a model from a different family (ADR-005).
 *
 * The engine derives factual questions with known answers from the extracted document
 * (series or parallel, number of roots, turning point). The reviewer sees only the image and
 * the questions, never our answers, and the comparison is deterministic. Asking "does this
 * match?" was measured to fail: the reviewer flagged harmless naming and missed a parallel
 * circuit drawn as series. Independent answers avoid that agreement bias.
 */

const TOOL = "answer_questions";

export type CrosscheckResult = ReviewOutcome & { reviewer: string };

const Answers = z.object({
  answers: z.array(z.object({ id: z.string().max(80), answer: z.string().max(200) })).max(20),
});

const SYSTEM = `You answer factual questions about a STEM diagram by looking carefully at the image. Answer each question from the image alone. Give the shortest possible answer: one of the offered choices, or a single number. If the image does not show enough to answer, answer "unsure". Never guess. Answer only by calling ${TOOL}.`;

export async function crosscheck(input: {
  image: Uint8Array;
  format: "png" | "jpeg" | "webp" | "gif";
  doc: TactileDoc;
  deadline?: number;
  jobId?: string;
  /** The model that extracted the document: it never reviews its own work. */
  extractor?: string;
  /** Ordered model chain; default from UNSEEN_MODEL_VERIFY. */
  chain?: string[];
}): Promise<{ ok: true; result: CrosscheckResult | null; usage: ExtractUsage } | { ok: false; error: string; usage: ExtractUsage }> {
  const chain = reviewerChain(input.chain ?? models.verify(), input.extractor);
  const usage: ExtractUsage = { model: chain[0] ?? "none", inputTokens: 0, outputTokens: 0, costMicros: 0 };
  if (chain.length === 0) return { ok: false, error: "No independent reviewer model is configured", usage };
  const questions = reviewQuestions(input.doc);
  if (questions.length === 0) return { ok: true, result: null, usage }; // nothing checkable: no cost

  const tools: Tool[] = [
    {
      toolSpec: {
        name: TOOL,
        description: "Answer every question by id.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              answers: {
                type: "array",
                items: {
                  type: "object",
                  properties: { id: { type: "string" }, answer: { type: "string" } },
                  required: ["id", "answer"],
                },
              },
            },
            required: ["answers"],
          } as never,
        },
      },
    },
  ];
  const listed = questions
    .map((q) => `- id "${q.id}": ${q.text}${q.kind === "choice" ? ` Choices: ${q.choices.join(", ")}.` : ""}`)
    .join("\n");

  const call = await converseWithFallback({
    step: "crosscheck",
    jobId: input.jobId,
    chain,
    deadline: input.deadline ?? Date.now() + 40_000,
    minTimeMs: 3_000,
    build: (modelId) => ({
      modelId,
      system: [{ text: SYSTEM }],
      messages: [
        {
          role: "user",
          content: [
            { image: { format: input.format, source: { bytes: input.image } } },
            { text: `Questions about this diagram:\n${listed}` },
          ],
        },
      ],
      inferenceConfig: { maxTokens: 800, temperature: 0 },
      toolConfig: { tools, toolChoice: { tool: { name: TOOL } } },
    }),
  });
  const response = call.response;
  const modelId = call.modelId;
  usage.model = modelId;
  usage.fallback = call.chainIndex > 0;
  usage.inputTokens = call.inputTokens;
  usage.outputTokens = call.outputTokens;
  usage.costMicros = call.costMicros;

  const toolUse = response.output?.message?.content?.find((b) => b.toolUse?.name === TOOL)?.toolUse;
  const parsed = Answers.safeParse(toolUse?.input);
  if (!parsed.success) return { ok: false, error: "The reviewer did not return answers", usage };
  return { ok: true, result: { ...scoreReview(questions, parsed.data.answers), reviewer: modelId }, usage };
}

/** The review chain without the extracting model: a model never checks its own reading. */
export function reviewerChain(chain: string[], extractor?: string): string[] {
  const base = (id: string) => id.replace(/^(us|eu|apac|global)\./, "");
  return extractor ? chain.filter((m) => base(m) !== base(extractor)) : chain;
}

const STRUCTURAL = /^(rel-|turning-kind|roots$|intersections$)/;

/** Combine deterministic and blind-review results into one confidence level. */
export function combineConfidence(
  deterministic: "high" | "medium" | "low",
  modelSelf: "high" | "medium" | "low",
  review: CrosscheckResult | null,
  /** A fallback model read the photo: never above medium (WA-3). */
  fallback = false,
): "high" | "medium" | "low" {
  const rank = { low: 0, medium: 1, high: 2 } as const;
  let level = Math.min(rank[deterministic], rank[modelSelf]);
  if (fallback) level = Math.min(level, 1);
  if (review && review.agreement !== null) {
    // Structure (how parts connect, where a curve turns) changes what a student learns; a count is minor.
    const structural = review.mismatches.some((m) => STRUCTURAL.test(m.id));
    if (review.agreement < 0.5 || structural) level = 0;
    else if (review.mismatches.length > 0) level = Math.min(level, 1);
  } else {
    level = Math.min(level, 1); // no independent check: never "high"
  }
  return (["low", "medium", "high"] as const)[level]!;
}
