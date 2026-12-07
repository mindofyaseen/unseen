import "server-only";
import { ConverseCommand, type ContentBlock, type Message, type Tool } from "@aws-sdk/client-bedrock-runtime";
import { parseTactileDoc, tactileJsonSchema, TACTILE_SCHEMA_ID, type SchemaIssue, type TactileDoc } from "@unseen/tactile-schema";
import { bedrockClient, costMicros, models } from "../aws";

/**
 * Photo to Tactile, step 1: a vision model reads the diagram and must answer through one tool
 * call whose input is a Tactile JSON v1 document. Output is untrusted until the schema and the
 * deterministic verifier accept it.
 */

export const EXTRACT_TOOL = "submit_tactile_document";

export const EXTRACT_SYSTEM = `You convert STEM diagrams from photos and screenshots into Tactile JSON so that blind students can explore them by sound, touch and Braille.

Rules:
1. Answer only by calling the ${EXTRACT_TOOL} tool once. Never answer in plain text.
2. Be faithful to the image. Never invent elements, values or labels that are not visible. If something is unreadable, leave it out and say so in narration.summary.
3. Function graphs: when the equation is printed or can be read with certainty from labelled points, use a "function" element with "expr" in x (operators + - * / ^, functions sin cos tan sqrt abs exp ln log, constants pi and e). Otherwise trace the curve as a "curve" element with 20 to 200 points in graph coordinates.
4. Use the diagram's own axis ranges and units for "space". Include every visible labelled point as a landmark with the correct kind (vertex, root, intercept, intersection, max, min).
5. Circuits: every junction is a "node"; every wire or component between two junctions is an "edge" with "component" (wire, resistor, battery, capacitor, inductor, switch, bulb, diode, ammeter, voltmeter) and "value" with units exactly as printed (for example "100 ohm", "9 V"). Lay nodes out on a grid that preserves the picture's left, right, top and bottom.
6. Geometry: polygons, segments, points and labels in a coordinate frame that preserves proportions. Put measured lengths and angles in labels.
7. Bar charts and data charts: use "polygon" bars or "curve" lines plus labels with the values.
8. meta.subject is a dotted path such as math.functions, math.geometry, math.statistics or physics.circuits.
9. narration.summary is one or two plain sentences a blind student hears first. narration.tour is 3 to 8 short steps from left to right.
10. Set meta.confidence honestly: "low" if the photo is blurry, cropped or ambiguous.
11. Ids start with a letter and use only letters, digits, _ or -.`;

function toolSchema(): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = tactileJsonSchema();
  void _ignored;
  return schema;
}

export interface ExtractUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
}

export type ExtractResult =
  | { ok: true; doc: TactileDoc; usage: ExtractUsage; attempts: number }
  | { ok: false; error: string; issues?: SchemaIssue[]; usage: ExtractUsage; attempts: number };

function issuesText(issues: SchemaIssue[]): string {
  return issues
    .slice(0, 20)
    .map((i) => `- ${i.path || "(root)"}: ${i.message}`)
    .join("\n");
}

/** Run extraction with one automatic repair round when the document does not validate. */
export async function extractTactileDoc(input: {
  image: Uint8Array;
  format: "png" | "jpeg" | "webp" | "gif";
  id: string;
  hint?: string;
  locale?: string;
  /** Epoch ms by which every model call must finish (keeps the route under the 60 second limit). */
  deadline?: number;
}): Promise<ExtractResult> {
  const deadline = input.deadline ?? Date.now() + 48_000;
  const modelId = models.extract();
  const tools: Tool[] = [
    {
      toolSpec: {
        name: EXTRACT_TOOL,
        description: "Submit the diagram as one Tactile JSON v1 document.",
        inputSchema: { json: toolSchema() as never },
      },
    },
  ];

  const userContent: ContentBlock[] = [
    { image: { format: input.format, source: { bytes: input.image } } },
    {
      text: [
        `Convert this diagram. Use schema "${TACTILE_SCHEMA_ID}", id "${input.id}", locale "${input.locale ?? "en"}", meta.source.kind "photo".`,
        input.hint ? `The teacher adds this context (it may help, but trust the image over it): ${input.hint}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    },
  ];
  const messages: Message[] = [{ role: "user", content: userContent }];
  const usage: ExtractUsage = { model: modelId, inputTokens: 0, outputTokens: 0, costMicros: 0 };

  for (let attempt = 1; attempt <= 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 8_000) return { ok: false, error: "Out of time before the document validated", usage, attempts: attempt - 1 };
    const response = await bedrockClient().send(
      new ConverseCommand({
        modelId,
        system: [{ text: EXTRACT_SYSTEM }],
        messages,
        inferenceConfig: { maxTokens: 8000, temperature: 0 },
        toolConfig: { tools, toolChoice: { tool: { name: EXTRACT_TOOL } } },
      }),
      { abortSignal: AbortSignal.timeout(remaining) },
    );
    const inTok = response.usage?.inputTokens ?? 0;
    const outTok = response.usage?.outputTokens ?? 0;
    usage.inputTokens += inTok;
    usage.outputTokens += outTok;
    usage.costMicros += costMicros(modelId, inTok, outTok);

    const toolUse = response.output?.message?.content?.find((b) => b.toolUse?.name === EXTRACT_TOOL)?.toolUse;
    if (!toolUse) return { ok: false, error: "The model did not return a document", usage, attempts: attempt };

    const candidate = { ...(toolUse.input as Record<string, unknown>), schema: TACTILE_SCHEMA_ID, id: input.id };
    const parsed = parseTactileDoc(candidate);
    if (parsed.ok) {
      const doc = parsed.doc;
      doc.meta.source = { kind: "photo", imageKey: null };
      return { ok: true, doc, usage, attempts: attempt };
    }
    if (attempt === 2) return { ok: false, error: "The document did not match the schema", issues: parsed.issues, usage, attempts: attempt };

    // Repair round: show the model exactly what failed.
    messages.push(response.output!.message!, {
      role: "user",
      content: [
        {
          toolResult: {
            toolUseId: toolUse.toolUseId!,
            status: "error",
            content: [{ text: `The document is invalid. Fix these problems and call ${EXTRACT_TOOL} again:\n${issuesText(parsed.issues)}` }],
          },
        },
      ],
    });
  }
  return { ok: false, error: "unreachable", usage, attempts: 2 };
}
