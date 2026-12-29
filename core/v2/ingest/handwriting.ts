import { PageReading } from "@unseen/curriculum/page";
import { z } from "zod";
import { UNCLEAR_NOTE, type DocumentBlockInput } from "../reader/stream";

/**
 * A headless check of a handwritten page before it is read aloud. Handwriting recognition makes
 * confident looking mistakes, and a blind student cannot see that a line came out as "l|1~". So:
 *   - normalizeHints turns what is known about the photo (size, EXIF orientation, brightness and
 *     contrast) into a rotation and a contrast boost to apply before recognition, with reasons
 *   - evaluateSegments flags every part that is likely wrong as needsReview, with the honest line
 *     "I could not read this part clearly; please check it"
 *   - toHandwrittenBlocks turns the result into handwritten_note blocks for the reader
 * Nothing here changes or adds a word: a flagged part keeps the recognised text for the teacher,
 * and the student hears the warning instead of a guess.
 */

export const ImageHintsSchema = z.object({
  width: z.number().int().positive().max(20_000),
  height: z.number().int().positive().max(20_000),
  exifOrientation: z.number().int().min(1).max(8).optional(),
  /** Mean brightness, 0 to 255. */
  meanLuma: z.number().min(0).max(255).optional(),
  /** RMS contrast: the standard deviation of brightness over 255, 0 to 1. */
  contrast: z.number().min(0).max(1).optional(),
});
export type ImageHints = z.infer<typeof ImageHintsSchema>;

export interface NormalizedHints {
  /** Clockwise rotation that makes the page upright. */
  rotateDegrees: 0 | 90 | 180 | 270;
  /** The photo is a mirror image (EXIF 2, 4, 5 and 7: a front camera). */
  mirror: boolean;
  boostContrast: boolean;
  reasons: string[];
}

/** Thresholds for a photo too dark, too bright or too flat for handwriting. */
export const PHOTO_LIMITS = { darkBelow: 60, brightAbove: 215, flatBelow: 0.15, smallBelow: 600 } as const;

const EXIF: Record<number, { rotate: NormalizedHints["rotateDegrees"]; mirror: boolean }> = {
  1: { rotate: 0, mirror: false },
  2: { rotate: 0, mirror: true },
  3: { rotate: 180, mirror: false },
  4: { rotate: 180, mirror: true },
  5: { rotate: 90, mirror: true },
  6: { rotate: 90, mirror: false },
  7: { rotate: 270, mirror: true },
  8: { rotate: 270, mirror: false },
};

export function normalizeHints(input: ImageHints): NormalizedHints {
  const h = ImageHintsSchema.parse(input);
  const reasons: string[] = [];
  const exif = EXIF[h.exifOrientation ?? 1]!;
  if (exif.rotate) reasons.push(`The camera saved the photo turned; rotate it ${exif.rotate} degrees.`);
  if (exif.mirror) reasons.push("The photo is a mirror image, as from a front camera.");
  if (h.exifOrientation === undefined && h.width > h.height * 1.3) reasons.push("The photo is wider than tall; the page may be on its side.");
  let boost = false;
  if (h.meanLuma !== undefined && h.meanLuma < PHOTO_LIMITS.darkBelow) {
    boost = true;
    reasons.push("The photo is dark.");
  }
  if (h.meanLuma !== undefined && h.meanLuma > PHOTO_LIMITS.brightAbove) {
    boost = true;
    reasons.push("The photo is very bright; pencil may be faint.");
  }
  if (h.contrast !== undefined && h.contrast < PHOTO_LIMITS.flatBelow) {
    boost = true;
    reasons.push("The writing has low contrast against the paper.");
  }
  if (Math.min(h.width, h.height) < PHOTO_LIMITS.smallBelow) reasons.push("The photo is small; small writing may not be readable.");
  return { rotateDegrees: exif.rotate, mirror: exif.mirror, boostContrast: boost, reasons };
}

export const SegmentSchema = z.object({
  text: z.string().max(5000),
  confidence: z.number().min(0).max(1).optional(),
  box: z.object({ x: z.number(), y: z.number(), width: z.number().nonnegative(), height: z.number().nonnegative() }).optional(),
});
export type HandwritingSegment = z.infer<typeof SegmentSchema>;

export const EvaluateOptionsSchema = z.object({
  /** A recogniser score below this needs review. */
  threshold: z.number().min(0).max(1).default(0.6),
  /** Share of unknown characters above which a part needs review. */
  maxUnknownShare: z.number().min(0).max(1).default(0.3),
});
export type EvaluateOptions = z.input<typeof EvaluateOptionsSchema>;

export type ReviewReason = "low_confidence" | "unknown_characters" | "mixed_scripts" | "garbage" | "empty";

export interface EvaluatedSegment {
  index: number;
  /** The recognised text, unchanged. */
  text: string;
  confidence?: number;
  box?: HandwritingSegment["box"];
  needsReview: boolean;
  reasons: ReviewReason[];
  /** What the student hears: the text, or the honest warning. */
  spoken: string;
}

/** Characters a STEM note can hold: letters and marks of any script, digits, punctuation, math signs and spaces. */
const KNOWN = /[\p{L}\p{M}\p{N}\s.,;:!?'"()[\]{}+\-=/*^%<>&#$°±\u00D7\u00F7\u00B7_|~\u00B2\u00B3√πθαβγδΔλμσΣΩ∞≤≥≠≈\u060C\u061B\u061F\u06D4\u2019\u201C\u201D]/u;
const SCRIPTS: [string, RegExp][] = [
  ["latin", /\p{Script=Latin}/u],
  ["arabic", /\p{Script=Arabic}/u],
  ["devanagari", /\p{Script=Devanagari}/u],
  ["cyrillic", /\p{Script=Cyrillic}/u],
  ["greek_word", /\p{Script=Greek}{2,}/u],
];

function scriptsOf(word: string): string[] {
  return SCRIPTS.filter(([, re]) => re.test(word)).map(([name]) => name);
}

/** Why a part should be checked by a person. Empty when it looks fine. */
export function reviewReasons(seg: HandwritingSegment, options: EvaluateOptions = {}): ReviewReason[] {
  const opts = EvaluateOptionsSchema.parse(options);
  const text = seg.text.trim();
  if (!text) return ["empty"];
  const reasons: ReviewReason[] = [];
  if (seg.confidence !== undefined && seg.confidence < opts.threshold) reasons.push("low_confidence");
  const chars = [...text.replace(/\s/g, "")];
  const unknown = chars.filter((c) => !KNOWN.test(c) || c === "\uFFFD").length + (text.match(/\?{2,}/g)?.join("").length ?? 0);
  if (chars.length && unknown / chars.length > opts.maxUnknownShare) reasons.push("unknown_characters");
  // One word written in two scripts ("xبy") is a recognition mistake; a Latin word next to an Urdu word is fine.
  if (text.split(/\s+/).some((w) => scriptsOf(w).filter((s) => s !== "greek_word").length > 1)) reasons.push("mixed_scripts");
  const letters = chars.filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
  const symbolRun = /[|~_\\/`^]{3,}/.test(text);
  if (letters === 0 || symbolRun || (chars.length >= 3 && letters / chars.length < 0.35 && !/[=+\-*/^]/.test(text))) reasons.push("garbage");
  return reasons;
}

export function evaluateSegments(segments: readonly HandwritingSegment[], options: EvaluateOptions = {}): EvaluatedSegment[] {
  const opts = EvaluateOptionsSchema.parse(options);
  return z
    .array(SegmentSchema)
    .max(2000)
    .parse(segments)
    .map((seg, index) => {
      const reasons = reviewReasons(seg, opts);
      const needsReview = reasons.length > 0;
      return {
        index,
        text: seg.text,
        ...(seg.confidence !== undefined ? { confidence: seg.confidence } : {}),
        ...(seg.box ? { box: seg.box } : {}),
        needsReview,
        reasons,
        spoken: needsReview ? UNCLEAR_NOTE : seg.text.trim(),
      };
    });
}

/** The parts of a page reading (from the vision model): every block is one part, without a score. */
export function segmentsFromReading(reading: PageReading): HandwritingSegment[] {
  return PageReading.parse(reading).blocks.map((b) => ({ text: b.text }));
}

/** Evaluate a page reading or a list of parts. */
export function evaluateHandwriting(input: PageReading | readonly HandwritingSegment[], options: EvaluateOptions = {}): EvaluatedSegment[] {
  return evaluateSegments(Array.isArray(input) ? (input as HandwritingSegment[]) : segmentsFromReading(input as PageReading), options);
}

/**
 * Reader blocks: one handwritten_note per part. Without a recogniser score the block confidence is
 * 1 for a part that passed every check and 0 for one that did not; it is never made up in between.
 */
export function toHandwrittenBlocks(evaluated: readonly EvaluatedSegment[], idPrefix = "note"): DocumentBlockInput[] {
  return evaluated.map((e) => ({
    kind: "handwritten_note" as const,
    id: `${idPrefix}-${e.index + 1}`,
    text: e.text,
    segments: [{ text: e.text, ...(e.confidence !== undefined ? { confidence: e.confidence } : {}), needsReview: e.needsReview }],
    confidence: e.confidence ?? (e.needsReview ? 0 : 1),
    needsReview: e.needsReview,
  }));
}
