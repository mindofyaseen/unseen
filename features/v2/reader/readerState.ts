import {
  currentSentence,
  interceptAt,
  isAtEnd,
  nextBlock,
  nextSentence,
  pause,
  previousBlock,
  resume,
  speakStream,
  startCursor,
  type DescribeFallback,
  type DiagramHandoff,
  type DocumentStream,
  type ReadingCursor,
  type ResumeState,
} from "@/core/v2/reader";

/**
 * The Document Reader page as a pure state machine. The page speaks `speech` each time its `seq`
 * changes and sends `heard` back with that seq once it has probably been heard; a stale `heard`
 * (from words that were cut off by a pause or a key) is ignored. The Conductor itself lives in the
 * page, because it keeps its own state; this reducer only knows that a diagram is open.
 */

export type ReaderMode = "empty" | "ready" | "reading" | "paused" | "diagram" | "ended";

export interface Speech {
  text: string;
  seq: number;
  /** True when reading goes on by itself once these words are heard. */
  advance: boolean;
}

export interface ReaderState {
  stream: DocumentStream | null;
  cursor: ReadingCursor;
  mode: ReaderMode;
  /** The diagram the Conductor walks, while mode is "diagram". */
  handoff: DiagramHandoff | null;
  /** A diagram that can only be described, being spoken now. */
  describe: DescribeFallback | null;
  /** The last pause, kept per stream id by the page. */
  saved: ResumeState | null;
  speech: Speech | null;
  /** One calm line that says what the reader is doing, shown and kept for screen readers. */
  status: string;
}

export type ReaderAction =
  | { type: "load"; stream: DocumentStream; saved?: ResumeState | null }
  | { type: "toggle"; heardMs?: number }
  | { type: "pause"; heardMs?: number }
  | { type: "heard"; seq: number }
  | { type: "nextBlock" }
  | { type: "previousBlock" }
  | { type: "repeat" }
  | { type: "nextDiagram" }
  | { type: "stop" }
  | { type: "backToReading"; state: ResumeState }
  | { type: "say"; text: string };

const ORIGIN: ReadingCursor = { blockIndex: 0, sentenceIndex: 0, charOffset: 0 };

export const initialReader: ReaderState = { stream: null, cursor: ORIGIN, mode: "empty", handoff: null, describe: null, saved: null, speech: null, status: "Choose a document or the sample to start." };

const speak = (s: ReaderState, text: string, advance = false): Speech => ({ text, seq: (s.speech?.seq ?? 0) + 1, advance });

/** Read from the cursor: a sentence, a diagram handoff, a described diagram or the end. */
function readHere(s: ReaderState, stream: DocumentStream, cursor: ReadingCursor, prefix = ""): ReaderState {
  const base = { ...s, stream, cursor, handoff: null, describe: null };
  if (isAtEnd(stream, cursor)) {
    return { ...base, mode: "ended", saved: pause(stream, cursor), speech: speak(s, `${prefix}End of the document. Press Space to read it again.`), status: "End of the document." };
  }
  const event = interceptAt(stream, cursor);
  if (event?.kind === "handoff") {
    return { ...base, mode: "diagram", handoff: event, speech: prefix ? speak(s, prefix.trim()) : s.speech, status: "Exploring a diagram with the Conductor." };
  }
  if (event?.kind === "describe") {
    return { ...base, mode: "reading", describe: event, speech: speak(s, `${prefix}${event.spoken} ${event.suggestion}`, true), status: `Describing a diagram: ${event.spoken}` };
  }
  const line = currentSentence(stream, cursor);
  const text = line?.text ?? "";
  return { ...base, mode: "reading", speech: speak(s, `${prefix}${text}`, true), status: `Reading: ${text}` };
}

/** The start of a block, as a cursor. */
function blockStart(stream: DocumentStream, blockIndex: number): ReadingCursor {
  const spoken = speakStream(stream);
  const line = spoken.lines[spoken.firstLine[blockIndex] ?? -1];
  return line ? { blockIndex: line.blockIndex, sentenceIndex: line.sentenceIndex, charOffset: line.start } : startCursor(stream);
}

/** About 160 words a minute, the pace of a calm voice. A short line still takes a moment. */
export const expectedMs = (text: string): number => Math.max(600, text.split(/\s+/).filter(Boolean).length * 380);

/**
 * A sentence paused once most of it was heard is not read again on resume: the place moves on to the
 * next one. S still repeats it on purpose. Without a time (`heardMs`), the place stays where it is.
 */
function pauseCursor(s: ReaderState, stream: DocumentStream, heardMs?: number): ReadingCursor {
  if (heardMs === undefined || s.mode !== "reading" || s.describe || !s.speech?.advance) return s.cursor;
  if (heardMs < 0.7 * expectedMs(s.speech.text)) return s.cursor;
  return nextSentence(stream, s.cursor);
}

function paused(s: ReaderState, stream: DocumentStream, words: string, heardMs?: number): ReaderState {
  const cursor = pauseCursor(s, stream, heardMs);
  const saved = pause(stream, cursor);
  s = { ...s, cursor };
  return { ...s, mode: "paused", saved, describe: null, speech: speak(s, words), status: `Paused at: ${saved.sentenceText || "the end"}` };
}

export function readerReducer(s: ReaderState, a: ReaderAction): ReaderState {
  if (a.type === "load") {
    const fresh: ReaderState = { ...initialReader, speech: s.speech };
    if (a.saved && a.saved.streamId === a.stream.id) {
      try {
        const r = resume(a.stream, a.saved);
        if (r.sentence) {
          return { ...fresh, stream: a.stream, cursor: r.cursor, mode: "paused", saved: a.saved, speech: speak(s, `${a.stream.title} is open. Resuming at: ${r.sentence} Press Space to go on.`), status: `Resuming at: ${r.sentence}` };
        }
      } catch {
        // A saved place that does not fit is dropped; reading starts at the top.
      }
    }
    return { ...fresh, stream: a.stream, cursor: startCursor(a.stream), mode: "ready", speech: speak(s, `${a.stream.title} is open, ${a.stream.blocks.length} parts. Press Space to read, and Space again to pause.`), status: `${a.stream.title} is open. Press Space to read.` };
  }
  if (a.type === "say") return { ...s, speech: speak(s, a.text), status: a.text };
  const stream = s.stream;
  if (!stream) return a.type === "heard" ? s : { ...s, speech: speak(s, "Choose a document or the sample first.") };

  // While the Conductor has the diagram, only its own signal returns to reading.
  if (s.mode === "diagram" && a.type !== "backToReading" && a.type !== "heard") return s;

  switch (a.type) {
    case "toggle":
      if (s.mode === "reading") return paused(s, stream, "Paused. Press Space to go on.", a.heardMs);
      if (s.mode === "ended" || s.mode === "ready") return readHere(s, stream, s.mode === "ended" ? startCursor(stream) : s.cursor);
      if (s.saved) {
        try {
          return readHere(s, stream, resume(stream, s.saved).cursor);
        } catch {
          return readHere(s, stream, s.cursor);
        }
      }
      return readHere(s, stream, s.cursor);
    case "pause":
      return s.mode === "reading" ? paused(s, stream, "Paused. Press Space to go on.", a.heardMs) : s;
    case "heard":
      if (s.mode !== "reading" || !s.speech?.advance || a.seq !== s.speech.seq) return s;
      if (s.describe) return readHere(s, stream, s.describe.resumeState.cursor);
      return readHere(s, stream, nextSentence(stream, s.cursor));
    case "nextBlock":
      return readHere(s, stream, nextBlock(stream, s.cursor));
    case "previousBlock":
      return readHere(s, stream, previousBlock(stream, s.cursor));
    case "repeat":
      return readHere(s, stream, isAtEnd(stream, s.cursor) ? s.cursor : sentenceStart(stream, s.cursor));
    case "nextDiagram": {
      const from = isAtEnd(stream, s.cursor) ? stream.blocks.length : s.cursor.blockIndex + 1;
      const i = stream.blocks.findIndex((b, j) => j >= from && b.kind === "diagram_ref");
      if (i < 0) return { ...paused(s, stream, "There are no more diagrams after this point. Press Space to go on reading."), status: "No more diagrams after this point." };
      return readHere(s, stream, blockStart(stream, i));
    }
    case "stop":
      return paused(s, stream, "Stopped. Press Space to go on from here.");
    case "backToReading": {
      let cursor: ReadingCursor;
      try {
        cursor = resume(stream, a.state).cursor;
      } catch {
        cursor = nextBlock(stream, s.cursor);
      }
      return readHere(s, stream, cursor, "Back to reading. ");
    }
  }
}

/** The start of the sentence under the cursor, so a repeat says it whole. */
function sentenceStart(stream: DocumentStream, c: ReadingCursor): ReadingCursor {
  const line = currentSentence(stream, c);
  return line ? { blockIndex: line.blockIndex, sentenceIndex: line.sentenceIndex, charOffset: line.start } : c;
}
