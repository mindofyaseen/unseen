import { speakable } from "@unseen/engine";
import { z } from "zod";
import { compileProsody, toPlainText, type ProsodyPart } from "../prosody/prosody";
import { splitSentences } from "./segment";

/**
 * The document stream of the Document Reader (Unseen 2.0). Any source (a textbook page, a WhatsApp
 * chat, a handwritten note) becomes one list of blocks in reading order. Each block is spoken as a
 * list of sentences, and the reading cursor moves over those sentences. A diagram is only a
 * reference here: the interceptor hands it to the explorer, and reading resumes after it.
 */

export const STREAM_LIMITS = { blocks: 5000, text: 20_000, options: 12, columns: 20, rows: 500 } as const;

/** Below this a handwritten note is read with an honest warning. */
export const NOTE_REVIEW_BELOW = 0.6;

/** The one sentence said for a part of a note that could not be read. Never a guess at the words. */
export const UNCLEAR_NOTE = "I could not read this part clearly; please check it.";

const Text = z.string().trim().min(1).max(STREAM_LIMITS.text);
const BlockId = z.string().trim().min(1).max(120);

const Prose = z.object({ kind: z.literal("prose"), id: BlockId.optional(), text: Text });
const Heading = z.object({ kind: z.literal("heading"), id: BlockId.optional(), text: Text.max(500), level: z.number().int().min(1).max(6).default(1) });
const Mcq = z.object({
  kind: z.literal("mcq"),
  id: BlockId.optional(),
  stem: Text,
  options: z.array(z.object({ key: z.string().trim().min(1).max(4), text: Text.max(2000) })).min(2).max(STREAM_LIMITS.options),
  /** The right option's key, for a later check. Never read aloud. */
  answerKey: z.string().trim().min(1).max(4).optional(),
});
const MathEquation = z.object({
  kind: z.literal("math_equation"),
  id: BlockId.optional(),
  /** Plain math text, for example "y = x^2 - 4". */
  source: Text.max(2000),
  /** Words to say instead of the compiled prosody, when the source cannot be compiled. */
  spoken: Text.optional(),
});
const Table = z.object({
  kind: z.literal("table"),
  id: BlockId.optional(),
  caption: Text.max(500).optional(),
  header: z.array(z.string().trim().max(200)).min(1).max(STREAM_LIMITS.columns),
  rows: z.array(z.array(z.string().trim().max(2000)).max(STREAM_LIMITS.columns)).max(STREAM_LIMITS.rows),
});
const DiagramRef = z.object({
  kind: z.literal("diagram_ref"),
  id: BlockId.optional(),
  diagramId: BlockId,
  /** What the diagram shows, in one or two sentences. */
  description: Text.max(2000),
  where: z.string().trim().max(120).optional(),
  /** The Tactile document, if one was made. Checked by the interceptor, never trusted here. */
  doc: z.unknown().optional(),
});
const NoteSegment = z.object({
  text: z.string().max(STREAM_LIMITS.text),
  confidence: z.number().min(0).max(1).optional(),
  needsReview: z.boolean().optional(),
});
const HandwrittenNote = z.object({
  kind: z.literal("handwritten_note"),
  id: BlockId.optional(),
  text: z.string().max(STREAM_LIMITS.text),
  segments: z.array(NoteSegment).max(500).optional(),
  /** 0 to 1. */
  confidence: z.number().min(0).max(1),
  needsReview: z.boolean().optional(),
});

export const DocumentBlockSchema = z.discriminatedUnion("kind", [Prose, Heading, Mcq, MathEquation, Table, DiagramRef, HandwrittenNote]);

export const DocumentStreamSchema = z.object({
  id: BlockId,
  title: Text.max(200),
  blocks: z.array(DocumentBlockSchema).min(1).max(STREAM_LIMITS.blocks),
});

type WithId<T> = T extends unknown ? Omit<T, "id"> & { id: string } : never;
/** A block after parsing: every block has an id. */
export type DocumentBlock = WithId<z.output<typeof DocumentBlockSchema>>;
export type DocumentBlockInput = z.input<typeof DocumentBlockSchema>;
export type DocumentBlockKind = DocumentBlock["kind"];
export interface DocumentStream {
  id: string;
  title: string;
  blocks: DocumentBlock[];
}
export type DocumentStreamInput = z.input<typeof DocumentStreamSchema>;

export type StreamParse = { ok: true; stream: DocumentStream } | { ok: false; issues: { path: string; message: string }[] };

/** Validate a stream from outside. Blocks without an id get "b1", "b2" and so on; ids must be unique. */
export function parseDocumentStream(input: unknown): StreamParse {
  const result = DocumentStreamSchema.safeParse(input);
  if (!result.success) return { ok: false, issues: result.error.issues.map((i) => ({ path: i.path.map(String).join("."), message: i.message })) };
  const seen = new Set<string>();
  const issues: { path: string; message: string }[] = [];
  const blocks = result.data.blocks.map((b, i) => {
    const id = b.id ?? `b${i + 1}`;
    if (seen.has(id)) issues.push({ path: `blocks.${i}.id`, message: `duplicate block id "${id}"` });
    seen.add(id);
    return { ...b, id } as DocumentBlock;
  });
  if (issues.length) return { ok: false, issues };
  return { ok: true, stream: { id: result.data.id, title: result.data.title, blocks } };
}

/** Parse and throw a readable error. For trusted input such as fixtures. */
export function assertDocumentStream(input: unknown): DocumentStream {
  const r = parseDocumentStream(input);
  if (!r.ok) throw new Error(`Invalid document stream: ${r.issues.map((i) => `${i.path} ${i.message}`).join("; ")}`);
  return r.stream;
}

/** One sentence the reader says. Math carries its prosody parts as well. */
export interface SpokenSentence {
  text: string;
  parts?: ProsodyPart[];
}

/** Spoken words and prosody of one equation. Falls back to the engine's word table when the source does not compile. */
export function speakEquation(source: string, spoken?: string): { text: string; parts?: ProsodyPart[] } {
  if (spoken) return { text: spoken };
  try {
    const parts = compileProsody(source);
    return { text: toPlainText(parts), parts };
  } catch {
    return { text: speakable(source) };
  }
}

const end = (s: string) => (/[.!?:;]$/.test(s) ? s : `${s}.`);

function tableSentences(b: Extract<DocumentBlock, { kind: "table" }>): SpokenSentence[] {
  const name = (i: number) => b.header[i] || `column ${i + 1}`;
  const rows = b.rows.length;
  const intro = `${b.caption ? `Table: ${b.caption.replace(/[.]$/, "")}` : "A table"}, with ${b.header.length} ${b.header.length === 1 ? "column" : "columns"} and ${rows} ${rows === 1 ? "row" : "rows"}.`;
  const out: SpokenSentence[] = [{ text: intro }];
  b.rows.forEach((row, r) => {
    const cells = row.map((cell, c) => `${name(c)} ${cell || "empty"}`);
    out.push({ text: `Row ${r + 1}: ${cells.join(", ")}.` });
  });
  if (!rows) out.push({ text: `Columns: ${b.header.map((_, i) => name(i)).join(", ")}.` });
  return out;
}

function noteSentences(b: Extract<DocumentBlock, { kind: "handwritten_note" }>): SpokenSentence[] {
  const out: SpokenSentence[] = [{ text: "Handwritten note." }];
  if (b.segments?.length) {
    for (const s of b.segments) {
      const unclear = s.needsReview ?? (s.confidence !== undefined && s.confidence < NOTE_REVIEW_BELOW);
      if (unclear || !s.text.trim()) out.push({ text: UNCLEAR_NOTE });
      else out.push(...splitSentences(s.text).map((text) => ({ text })));
    }
  } else if ((b.needsReview ?? b.confidence < NOTE_REVIEW_BELOW) || !b.text.trim()) out.push({ text: UNCLEAR_NOTE });
  else out.push(...splitSentences(b.text).map((text) => ({ text })));
  // Two warnings in a row say nothing new.
  return out.filter((s, i) => !(s.text === UNCLEAR_NOTE && out[i - 1]?.text === UNCLEAR_NOTE));
}

/** How one block is spoken, as sentences. Every block has at least one. */
export function blockSentences(b: DocumentBlock): SpokenSentence[] {
  switch (b.kind) {
    case "prose":
      return splitSentences(b.text).map((text) => ({ text }));
    case "heading":
      return [{ text: b.text.replace(/\s+/g, " ") }];
    case "mcq": {
      const stem = splitSentences(b.stem).map((text) => ({ text }));
      return [...stem, ...b.options.map((o) => ({ text: `Option ${o.key.toUpperCase()}: ${end(o.text)}` }))];
    }
    case "math_equation": {
      const { text, parts } = speakEquation(b.source, b.spoken);
      return [{ text: `Equation: ${text}`, ...(parts ? { parts } : {}) }];
    }
    case "table":
      return tableSentences(b);
    case "diagram_ref": {
      const [first = b.description, ...rest] = splitSentences(b.description);
      const out: SpokenSentence[] = [{ text: `Diagram: ${first}` }, ...rest.map((text) => ({ text }))];
      if (b.where) out.push({ text: end(`It is ${b.where}`) });
      return out;
    }
    case "handwritten_note":
      return noteSentences(b);
  }
}
