import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { z } from "zod";
import { gateScene } from "../sceneGraph/gate";
import type { SceneGraph } from "../sceneGraph/types";
import { currentSentence, nextBlock, pause, type ReadingCursor, type ResumeState } from "./cursor";
import type { DocumentBlock, DocumentStream } from "./stream";

/**
 * The diagram interceptor. When reading reaches a diagram, the reader stops and either hands the
 * diagram to the explorer (through the AI Conductor) or, when the diagram cannot be trusted, only
 * describes it and says so. A diagram is explored only when:
 *  1. its Tactile document passes the schema (parseTactileDoc),
 *  2. it passes the scene gate (gateScene: engine checks and a shape on layer 1),
 *  3. the pipeline was sure of it: meta.confidence is not "low", and no strict category (geometry by
 *     default) has a "low" per category confidence.
 * Exploring a diagram that may be wrong teaches the wrong thing, so the fallback is honest instead.
 */

export type DiagramBlock = Extract<DocumentBlock, { kind: "diagram_ref" }>;

export type ExactSuggestion = "exact_input" | "verify_by_teacher";

export interface DiagramHandoff {
  kind: "handoff";
  diagramId: string;
  doc: TactileDoc;
  scene: SceneGraph;
  /** Where reading goes on after the diagram: the start of the next block. */
  resumeState: ResumeState;
}

export interface DescribeFallback {
  kind: "describe";
  diagramId: string;
  /** The description, then one honest sentence about why it is not explorable. */
  spoken: string;
  reasons: string[];
  /** What a teacher can do: type the shape exactly, or check it by hand. */
  suggest: ExactSuggestion;
  /** Words for the suggestion, for the teacher view. */
  suggestion: string;
  resumeState: ResumeState;
}

export type InterceptEvent = DiagramHandoff | DescribeFallback;

const InterceptOptionsSchema = z.object({
  /** Categories whose "low" confidence blocks exploring. */
  strictCategories: z.array(z.enum(["geometry", "function", "circuit", "chart", "other"])).max(5).default(["geometry"]),
  /** Block on "medium" too, for a stricter classroom. */
  blockOnMedium: z.boolean().default(false),
});
export type InterceptOptions = z.input<typeof InterceptOptionsSchema>;

/** Per category confidence, read without trusting its presence: older documents have none. */
const CategoryList = z.array(z.object({ category: z.string(), level: z.enum(["high", "medium", "low"]), reason: z.string().optional(), suggest: z.enum(["exact_input", "verify_by_teacher"]).optional() }));

const SUGGESTIONS: Record<ExactSuggestion, string> = {
  exact_input: "A teacher can type this diagram exactly, as an equation or a shape, to make it explorable.",
  verify_by_teacher: "A teacher can check this diagram by hand to make it explorable.",
};

/** Why a checked document should still not be explored, or null when it may. */
export function confidenceProblems(doc: TactileDoc, options: InterceptOptions = {}): { reasons: string[]; suggest: ExactSuggestion } | null {
  const opts = InterceptOptionsSchema.parse(options);
  const weak = (level: string) => level === "low" || (opts.blockOnMedium && level === "medium");
  const reasons: string[] = [];
  let suggest: ExactSuggestion = "exact_input";
  if (weak(doc.meta.confidence)) reasons.push(`The reading of this diagram has ${doc.meta.confidence} confidence.`);
  const raw = (doc.meta as { categoryConfidence?: unknown }).categoryConfidence;
  const list = raw === undefined ? [] : (CategoryList.safeParse(raw).data ?? []);
  for (const c of list) {
    if (!weak(c.level) || !(opts.strictCategories as string[]).includes(c.category)) continue;
    reasons.push(`The ${c.category} in this diagram has ${c.level} confidence${c.reason ? `: ${c.reason.replace(/[.]$/, "")}` : ""}.`);
    if (c.suggest) suggest = c.suggest;
  }
  return reasons.length ? { reasons, suggest } : null;
}

/** The resume state after a diagram: the start of the next block, or the end of the stream. */
function afterDiagram(stream: DocumentStream, cursor: ReadingCursor): ResumeState {
  return pause(stream, nextBlock(stream, cursor));
}

function describe(block: DiagramBlock, reasons: string[], suggest: ExactSuggestion, resumeState: ResumeState, note: string): DescribeFallback {
  const description = block.description.replace(/\s+/g, " ").trim();
  return {
    kind: "describe",
    diagramId: block.diagramId,
    spoken: `${/[.!?]$/.test(description) ? description : `${description}.`} ${note}`,
    reasons,
    suggest,
    suggestion: SUGGESTIONS[suggest],
    resumeState,
  };
}

/** Check one diagram block. Pure: the same block always gives the same event. */
export function interceptBlock(stream: DocumentStream, cursor: ReadingCursor, block: DiagramBlock, options: InterceptOptions = {}): InterceptEvent {
  const resumeState = afterDiagram(stream, cursor);
  if (block.doc === undefined) {
    return describe(block, ["There is no exact diagram for this figure yet."], "exact_input", resumeState, "I can only describe this diagram; there is no exact version to explore yet.");
  }
  const parsed = parseTactileDoc(block.doc);
  if (!parsed.ok) {
    return describe(block, parsed.issues.slice(0, 5).map((i) => `${i.path || "document"}: ${i.message}`), "exact_input", resumeState, "I can only describe this diagram; its exact version did not pass the checks.");
  }
  const gate = gateScene(parsed.doc);
  if (!gate.ok) {
    return describe(block, gate.issues.slice(0, 5).map((i) => i.message), "verify_by_teacher", resumeState, "I can only describe this diagram; its exact version did not pass the checks.");
  }
  const weak = confidenceProblems(gate.doc, options);
  if (weak) {
    return describe(block, weak.reasons, weak.suggest, resumeState, "I am not sure I read this diagram correctly, so I will only describe it instead of letting you explore something that may be wrong.");
  }
  return { kind: "handoff", diagramId: block.diagramId, doc: gate.doc, scene: gate.scene, resumeState };
}

/** When the cursor is on a diagram, the event to act on; null on any other block. */
export function interceptAt(stream: DocumentStream, cursor: ReadingCursor, options: InterceptOptions = {}): InterceptEvent | null {
  const line = currentSentence(stream, cursor);
  const block = line ? stream.blocks[line.blockIndex] : undefined;
  if (!block || block.kind !== "diagram_ref") return null;
  return interceptBlock(stream, cursor, block, options);
}
