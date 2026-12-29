import { z } from "zod";
import type { ProsodyPart } from "../prosody/prosody";
import { splitWords } from "./segment";
import { blockSentences, type DocumentStream } from "./stream";

/**
 * The reading cursor. A stream is spoken as one line of sentences; the cursor names a block, a
 * sentence inside it and a character offset into the whole spoken text. Every function is pure:
 * the same stream and cursor give the same answer in the browser, on the server and in tests.
 *
 * Pause and resume: a pause keeps the start of the sentence being read (or of the word, for a
 * student who wants to go on from the exact word) and the sentence text itself. On resume the text
 * is checked again, so an edit to the stream in between (a teacher fixed a typo, a block was added
 * above) never drops the student in a random place: the reader finds the same sentence, or the
 * closest one, and says which it did.
 */

export interface ReadingCursor {
  /** Index into stream.blocks. Equal to blocks.length at the end of the stream. */
  blockIndex: number;
  /** Index of the sentence inside the block. */
  sentenceIndex: number;
  /** Offset into the whole spoken text (sentences joined by one space). */
  charOffset: number;
}

export interface SpokenLine {
  blockIndex: number;
  sentenceIndex: number;
  blockId: string;
  text: string;
  parts?: ProsodyPart[];
  /** Offset of the first character in the whole spoken text. */
  start: number;
  /** Offset just past the last character. */
  end: number;
}

export interface SpokenStream {
  lines: SpokenLine[];
  /** Length of the whole spoken text. */
  length: number;
  /** Index into `lines` of the first sentence of each block. */
  firstLine: number[];
}

const cache = new WeakMap<DocumentStream, SpokenStream>();

/** The spoken sentences of a stream, with offsets. Cached per stream object; treat streams as immutable. */
export function speakStream(stream: DocumentStream): SpokenStream {
  const hit = cache.get(stream);
  if (hit) return hit;
  const lines: SpokenLine[] = [];
  const firstLine: number[] = [];
  let offset = 0;
  stream.blocks.forEach((block, blockIndex) => {
    firstLine.push(lines.length);
    blockSentences(block).forEach((s, sentenceIndex) => {
      if (lines.length) offset += 1;
      lines.push({ blockIndex, sentenceIndex, blockId: block.id, text: s.text, ...(s.parts ? { parts: s.parts } : {}), start: offset, end: offset + s.text.length });
      offset += s.text.length;
    });
  });
  const spoken = { lines, length: offset, firstLine };
  cache.set(stream, spoken);
  return spoken;
}

/** The whole spoken text, for a screen reader or a search. */
export function spokenText(stream: DocumentStream): string {
  return speakStream(stream).lines.map((l) => l.text).join(" ");
}

const cursorOf = (line: SpokenLine, offsetInLine = 0): ReadingCursor => ({
  blockIndex: line.blockIndex,
  sentenceIndex: line.sentenceIndex,
  charOffset: line.start + Math.max(0, Math.min(offsetInLine, line.text.length)),
});

export function endCursor(stream: DocumentStream): ReadingCursor {
  return { blockIndex: stream.blocks.length, sentenceIndex: 0, charOffset: speakStream(stream).length };
}

export function isAtEnd(stream: DocumentStream, c: ReadingCursor): boolean {
  return c.blockIndex >= stream.blocks.length;
}

/** Index into lines for a cursor, or -1 at the end or for a cursor that does not fit the stream. */
export function lineIndexOf(stream: DocumentStream, c: ReadingCursor): number {
  const s = speakStream(stream);
  const first = s.firstLine[c.blockIndex];
  if (first === undefined) return -1;
  const i = first + c.sentenceIndex;
  return s.lines[i]?.blockIndex === c.blockIndex ? i : -1;
}

export function currentSentence(stream: DocumentStream, c: ReadingCursor): SpokenLine | null {
  const i = lineIndexOf(stream, c);
  return i < 0 ? null : speakStream(stream).lines[i]!;
}

export function startCursor(stream: DocumentStream): ReadingCursor {
  const first = speakStream(stream).lines[0];
  return first ? cursorOf(first) : endCursor(stream);
}

/** The line a cursor is in, found from its offset when the indexes do not fit. */
function lineFor(stream: DocumentStream, c: ReadingCursor): number {
  const i = lineIndexOf(stream, c);
  if (i >= 0) return i;
  if (isAtEnd(stream, c)) return speakStream(stream).lines.length;
  return lineIndexOf(stream, seek(stream, c.charOffset));
}

export function nextSentence(stream: DocumentStream, c: ReadingCursor): ReadingCursor {
  const s = speakStream(stream);
  const next = s.lines[lineFor(stream, c) + 1];
  return next ? cursorOf(next) : endCursor(stream);
}

/** The start of the sentence before. From the middle of a sentence this still goes one sentence back. */
export function previousSentence(stream: DocumentStream, c: ReadingCursor): ReadingCursor {
  const s = speakStream(stream);
  const prev = s.lines[Math.max(0, lineFor(stream, c) - 1)];
  return prev ? cursorOf(prev) : startCursor(stream);
}

export function nextBlock(stream: DocumentStream, c: ReadingCursor): ReadingCursor {
  if (isAtEnd(stream, c)) return endCursor(stream);
  const s = speakStream(stream);
  const first = s.firstLine[c.blockIndex + 1];
  const line = first === undefined ? undefined : s.lines[first];
  return line ? cursorOf(line) : endCursor(stream);
}

/** The start of the block before. From the end this is the start of the last block. */
export function previousBlock(stream: DocumentStream, c: ReadingCursor): ReadingCursor {
  const s = speakStream(stream);
  const target = Math.max(0, Math.min(c.blockIndex, stream.blocks.length) - 1);
  const line = s.lines[s.firstLine[target] ?? 0];
  return line ? cursorOf(line) : startCursor(stream);
}

/** The cursor at an offset of the spoken text. The space between two sentences belongs to the next one. */
export function seek(stream: DocumentStream, charOffset: number): ReadingCursor {
  const s = speakStream(stream);
  const at = Math.floor(Number.isFinite(charOffset) ? charOffset : 0);
  if (at >= s.length) return endCursor(stream);
  let lo = 0;
  let hi = s.lines.length - 1;
  // The last line that starts at or before the offset.
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s.lines[mid]!.start <= at) lo = mid;
    else hi = mid - 1;
  }
  const line = s.lines[lo];
  if (!line) return endCursor(stream);
  if (at >= line.end) {
    const next = s.lines[lo + 1];
    return next ? cursorOf(next) : endCursor(stream);
  }
  return cursorOf(line, at - line.start);
}

export const ResumeStateSchema = z.object({
  streamId: z.string().min(1).max(120),
  blockId: z.string().max(120),
  cursor: z.object({ blockIndex: z.number().int().min(0), sentenceIndex: z.number().int().min(0), charOffset: z.number().int().min(0) }),
  /** The sentence text at the pause, to check on resume. Empty at the end of the stream. */
  sentenceText: z.string().max(25_000),
  /** Where reading goes on inside that sentence: 0, or the start of a word. */
  offsetInSentence: z.number().int().min(0),
  /** The word reading goes on from, when paused by word. */
  word: z.string().max(200).optional(),
  byWord: z.boolean(),
});
export type ResumeState = z.infer<typeof ResumeStateSchema>;

/**
 * Pause. The resume state points at the start of the sentence being read, or with `byWord` at the
 * start of the word being read, so nothing the student half heard is lost.
 */
export function pause(stream: DocumentStream, c: ReadingCursor, opts: { byWord?: boolean } = {}): ResumeState {
  const line = currentSentence(stream, c) ?? currentSentence(stream, seek(stream, c.charOffset));
  if (!line || isAtEnd(stream, c)) {
    return { streamId: stream.id, blockId: "", cursor: endCursor(stream), sentenceText: "", offsetInSentence: 0, byWord: false };
  }
  const base = { streamId: stream.id, blockId: line.blockId, sentenceText: line.text, byWord: !!opts.byWord };
  if (!opts.byWord) return { ...base, cursor: cursorOf(line), offsetInSentence: 0 };
  const inLine = Math.max(0, Math.min(c.charOffset - line.start, line.text.length));
  const word = splitWords(line.text).filter((w) => w.start <= inLine).at(-1);
  if (!word) return { ...base, cursor: cursorOf(line), offsetInSentence: 0 };
  return { ...base, cursor: cursorOf(line, word.start), offsetInSentence: word.start, word: word.text };
}

/**
 * How resume found its place:
 * - exact: the same sentence at the same place
 * - moved: the same sentence, now somewhere else (a block was added or removed before it)
 * - similar: the sentence was edited; the closest sentence by its words
 * - block: the sentence is gone; the start of its block
 * - nearest: the block is gone too; the start of the nearest block
 */
export type ResumeMatch = "exact" | "moved" | "similar" | "block" | "nearest";

export interface ResumeResult {
  cursor: ReadingCursor;
  match: ResumeMatch;
  /** The sentence reading goes on from, or null at the end. */
  sentence: string | null;
}

const wordSet = (text: string) => new Set(splitWords(text.toLowerCase()).map((w) => w.text));

function similarity(a: string, b: string): number {
  const x = wordSet(a);
  const y = wordSet(b);
  if (!x.size && !y.size) return 1;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

/** Similar enough to be the same sentence after an edit. */
export const SIMILAR_AT_LEAST = 0.6;

/** Where the paused word sits in this sentence: the same offset if the word is still there, else its nearest copy, else 0. */
function wordOffset(text: string, state: ResumeState): number {
  if (!state.byWord || !state.word) return 0;
  const words = splitWords(text);
  const same = words.find((w) => w.start === state.offsetInSentence && w.text === state.word);
  if (same) return same.start;
  const copies = words.filter((w) => w.text === state.word);
  if (!copies.length) return 0;
  return copies.reduce((best, w) => (Math.abs(w.start - state.offsetInSentence) < Math.abs(best.start - state.offsetInSentence) ? w : best)).start;
}

/** Resume from a pause, on the same stream or on an edited one. Throws on a state that is not valid. */
export function resume(stream: DocumentStream, input: ResumeState): ResumeResult {
  const state = ResumeStateSchema.parse(input);
  const s = speakStream(stream);
  if (!state.sentenceText) return { cursor: endCursor(stream), match: "exact", sentence: null };
  const result = (line: SpokenLine, match: ResumeMatch, offset = 0): ResumeResult => ({ cursor: cursorOf(line, offset), match, sentence: line.text });

  const here = currentSentence(stream, state.cursor);
  if (here && here.blockId === state.blockId && here.text === state.sentenceText) return result(here, "exact", wordOffset(here.text, state));

  // Distance from the old place: by block first, then by sentence.
  const distance = (l: SpokenLine) => Math.abs(l.blockIndex - state.cursor.blockIndex) * 10_000 + Math.abs(l.sentenceIndex - state.cursor.sentenceIndex) + (l.blockId === state.blockId ? 0 : 5_000);
  const nearest = (lines: SpokenLine[]) => lines.reduce((best, l) => (distance(l) < distance(best) ? l : best));

  const same = s.lines.filter((l) => l.text === state.sentenceText);
  if (same.length) {
    const line = nearest(same);
    return result(line, "moved", wordOffset(line.text, state));
  }

  let best: { line: SpokenLine; score: number } | null = null;
  for (const line of s.lines) {
    const score = similarity(line.text, state.sentenceText);
    if (score < SIMILAR_AT_LEAST) continue;
    if (!best || score > best.score || (score === best.score && distance(line) < distance(best.line))) best = { line, score };
  }
  if (best) return result(best.line, "similar", wordOffset(best.line.text, state));

  const blockIndex = stream.blocks.findIndex((b) => b.id === state.blockId);
  if (blockIndex >= 0) {
    const first = s.lines[s.firstLine[blockIndex]!]!;
    return result(first, "block");
  }
  const clamped = Math.max(0, Math.min(state.cursor.blockIndex, stream.blocks.length - 1));
  const line = s.lines[s.firstLine[clamped] ?? 0];
  return line ? result(line, "nearest") : { cursor: endCursor(stream), match: "nearest", sentence: null };
}
