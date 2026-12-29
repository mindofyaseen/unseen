/**
 * Sentence and word segmentation for the reader. Intl.Segmenter is used when the runtime has it;
 * a regular expression does the same job when it does not. Both results then pass one merge step,
 * because neither knows STEM writing: "e.g. a graph", "Fig. 2 shows" and "see Eq. 3" are one
 * sentence each, and a decimal such as "3.5" never ends a sentence.
 */

/** Words that end with a full stop but do not end a sentence. Lower case, without the last stop. */
const ABBREVIATIONS = new Set([
  "e.g", "i.e", "eg", "ie", "cf", "vs", "etc", "approx", "fig", "figs", "eq", "eqs", "no", "nos", "ex", "sec", "ch", "vol", "pp", "p",
  "dr", "mr", "mrs", "ms", "prof", "sr", "jr", "st", "mt", "al", "ref", "refs", "def", "thm", "min", "max", "avg", "dept", "govt", "pvt", "ltd",
]);

/** Abbreviations that often end a sentence too: merged only when the next piece does not start a new sentence. */
const SOFT = new Set(["etc", "al", "min", "max", "ltd", "no", "nos", "p", "pp", "ex", "st", "def"]);

type Seg = { segment: string; index: number; isWordLike?: boolean };
type SegmenterLike = { segment(text: string): Iterable<Seg> };

function segmenter(granularity: "sentence" | "word"): SegmenterLike | null {
  const Ctor = (Intl as unknown as { Segmenter?: new (locale?: string, opts?: { granularity: string }) => SegmenterLike }).Segmenter;
  if (typeof Ctor !== "function") return null;
  try {
    return new Ctor("en", { granularity });
  } catch {
    return null;
  }
}

let forceFallback = false;
/** For tests: run the regular expression path even where Intl.Segmenter exists. */
export function useSegmenterFallback(on: boolean): void {
  forceFallback = on;
}

function rawSentences(text: string): string[] {
  const seg = forceFallback ? null : segmenter("sentence");
  if (seg) return [...seg.segment(text)].map((s) => s.segment);
  // A stop, question or exclamation mark (with closing quotes or brackets), then space, ends a piece.
  const out: string[] = [];
  const re = /[.!?]+["'\u201D\u2019)\]]*\s+/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push(text.slice(last, m.index + m[0].length));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const lastWord = (piece: string) => {
  const m = /(\S+?)\.["'\u201D\u2019)\]]*$/.exec(piece.trim());
  return m ? m[1]!.toLowerCase().replace(/^[("'\u201C\u2018[]+/, "") : null;
};

/** A piece that starts in lower case, with a digit or with a closing mark continues the sentence before it. */
const continues = (next: string) => /^[\s]*[a-z0-9(,;:\u00B2\u00B3%)\]]/.test(next);

/** Split text into sentences, trimmed and never empty. */
export function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const pieces = rawSentences(clean);
  const out: string[] = [];
  for (const piece of pieces) {
    const prev = out.at(-1);
    if (prev !== undefined) {
      const word = lastWord(prev);
      const abbrev = word !== null && ABBREVIATIONS.has(word) && (!SOFT.has(word) || continues(piece));
      // "3." then "5 cm" is a decimal that a segmenter split; an abbreviation before anything continues.
      const decimal = /\d\.$/.test(prev.trim()) && /^\d/.test(piece);
      if (abbrev || decimal || !/[.!?]["'\u201D\u2019)\]]*\s*$/.test(prev)) {
        out[out.length - 1] = prev + piece;
        continue;
      }
    }
    out.push(piece);
  }
  return out.map((s) => s.trim()).filter((s) => s.length > 0);
}

export interface Word {
  text: string;
  /** Offset of the word inside the text it came from. */
  start: number;
}

/** The words of a sentence with their offsets. "3.5", "e.g." and "don't" stay one word each. */
export function splitWords(text: string): Word[] {
  const seg = forceFallback ? null : segmenter("word");
  if (seg) {
    const words = [...seg.segment(text)].filter((s) => s.isWordLike).map((s) => ({ text: s.segment, start: s.index }));
    // The word segmenter splits "e.g" from its stop; join a word that is glued to the next by a stop.
    const out: Word[] = [];
    for (const w of words) {
      const prev = out.at(-1);
      if (prev && text.slice(prev.start + prev.text.length, w.start) === "." && /^[A-Za-z]$/.test(w.text) && /^[A-Za-z](\.[A-Za-z])*$/.test(prev.text)) {
        prev.text = text.slice(prev.start, w.start + w.text.length);
        continue;
      }
      out.push({ ...w });
    }
    return out;
  }
  const re = /[\p{L}\p{N}\p{M}]+(?:[.'\u2019][\p{L}\p{N}\p{M}]+)*/gu;
  return [...text.matchAll(re)].map((m) => ({ text: m[0], start: m.index ?? 0 }));
}
