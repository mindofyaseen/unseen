import "server-only";
import { ConverseCommand, type Tool } from "@aws-sdk/client-bedrock-runtime";
import { z } from "zod";
import type { TactileDoc } from "@unseen/tactile-schema";
import { bedrockClient, costMicros, models } from "../aws";
import type { ExtractUsage } from "./extract";

/**
 * Photo to Tactile, layer 3: a model from a different family (Amazon Nova) compares the original
 * image with a compact description of the extracted document and lists disagreements.
 * Different families make correlated mistakes less likely (ADR-005).
 */

const TOOL = "report_comparison";

export const CrosscheckResult = z.object({
  agreement: z.number().min(0).max(1),
  problems: z
    .array(
      z.object({
        elementId: z.string().max(64).optional(),
        severity: z.enum(["minor", "major"]),
        description: z.string().max(300),
      }),
    )
    .max(20),
});
export type CrosscheckResult = z.infer<typeof CrosscheckResult>;

const SYSTEM = `You are a careful reviewer. You compare a diagram image with a structured description that another system produced from it. Report only real disagreements you can see in the image: wrong values, missing or extra elements, wrong positions, wrong labels, wrong axis ranges. Do not report style differences. Answer only by calling ${TOOL}. "agreement" is 1 when the description matches the image perfectly and 0 when it describes a different diagram.`;

/** A short, model-friendly view of the document: no styling, rounded numbers. */
export function describeForReview(doc: TactileDoc): string {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const lines = [
    `Title: ${doc.meta.title}`,
    `Subject: ${doc.meta.subject}`,
    `Axes: x from ${r(doc.space.x.min)} to ${r(doc.space.x.max)}, y from ${r(doc.space.y.min)} to ${r(doc.space.y.max)}`,
    "Elements:",
  ];
  for (const el of doc.elements) {
    switch (el.type) {
      case "function":
        lines.push(`- ${el.id}: function y = ${el.expr}${el.label ? ` (${el.label})` : ""}`);
        break;
      case "curve":
        lines.push(`- ${el.id}: traced curve through ${el.points.length} points from (${el.points[0]!.map(r).join(", ")}) to (${el.points.at(-1)!.map(r).join(", ")})`);
        break;
      case "edge":
        lines.push(`- ${el.id}: ${el.component ?? "connection"}${el.value ? ` ${el.value}` : ""} between ${el.from} and ${el.to}${el.label ? ` labelled ${el.label}` : ""}`);
        break;
      case "node":
      case "point":
        lines.push(`- ${el.id}: ${el.type} at (${el.at.map(r).join(", ")})${el.label ? ` labelled ${el.label}` : ""}`);
        break;
      case "label":
        lines.push(`- ${el.id}: text "${el.text}" at (${el.at.map(r).join(", ")})`);
        break;
      case "segment":
        lines.push(`- ${el.id}: segment from (${el.from.map(r).join(", ")}) to (${el.to.map(r).join(", ")})`);
        break;
      default:
        lines.push(`- ${el.id}: ${el.type} with ${el.points.length} corners`);
    }
  }
  if (doc.landmarks.length) {
    lines.push("Landmarks:");
    for (const lm of doc.landmarks) lines.push(`- ${lm.kind} at (${lm.at.map(r).join(", ")})`);
  }
  return lines.join("\n");
}

export async function crosscheck(input: {
  image: Uint8Array;
  format: "png" | "jpeg" | "webp" | "gif";
  doc: TactileDoc;
}): Promise<{ ok: true; result: CrosscheckResult; usage: ExtractUsage } | { ok: false; error: string; usage: ExtractUsage }> {
  const modelId = models.verify();
  const tools: Tool[] = [
    {
      toolSpec: {
        name: TOOL,
        description: "Report how well the description matches the image.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              agreement: { type: "number", minimum: 0, maximum: 1 },
              problems: {
                type: "array",
                maxItems: 20,
                items: {
                  type: "object",
                  properties: {
                    elementId: { type: "string" },
                    severity: { type: "string", enum: ["minor", "major"] },
                    description: { type: "string" },
                  },
                  required: ["severity", "description"],
                },
              },
            },
            required: ["agreement", "problems"],
          } as never,
        },
      },
    },
  ];
  const response = await bedrockClient().send(
    new ConverseCommand({
      modelId,
      system: [{ text: SYSTEM }],
      messages: [
        {
          role: "user",
          content: [
            { image: { format: input.format, source: { bytes: input.image } } },
            { text: `Description produced from this image:\n${describeForReview(input.doc)}` },
          ],
        },
      ],
      inferenceConfig: { maxTokens: 1500, temperature: 0 },
      toolConfig: { tools, toolChoice: { tool: { name: TOOL } } },
    }),
    { abortSignal: AbortSignal.timeout(40_000) },
  );
  const inTok = response.usage?.inputTokens ?? 0;
  const outTok = response.usage?.outputTokens ?? 0;
  const usage: ExtractUsage = { model: modelId, inputTokens: inTok, outputTokens: outTok, costMicros: costMicros(modelId, inTok, outTok) };
  const toolUse = response.output?.message?.content?.find((b) => b.toolUse?.name === TOOL)?.toolUse;
  const parsed = CrosscheckResult.safeParse(toolUse?.input);
  if (!parsed.success) return { ok: false, error: "The reviewer did not return a valid report", usage };
  return { ok: true, result: parsed.data, usage };
}

/** Combine deterministic and cross-model results into one confidence level. */
export function combineConfidence(
  deterministic: "high" | "medium" | "low",
  modelSelf: "high" | "medium" | "low",
  review: CrosscheckResult | null,
): "high" | "medium" | "low" {
  const rank = { low: 0, medium: 1, high: 2 } as const;
  let level = Math.min(rank[deterministic], rank[modelSelf]);
  if (review) {
    const majors = review.problems.filter((p) => p.severity === "major").length;
    if (review.agreement < 0.5 || majors >= 2) level = 0;
    else if (review.agreement < 0.8 || majors === 1) level = Math.min(level, 1);
  } else {
    level = Math.min(level, 1); // no independent check: never "high"
  }
  return (["low", "medium", "high"] as const)[level]!;
}
