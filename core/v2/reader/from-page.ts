import { speakable } from "@unseen/engine";
import { PageReading } from "@unseen/curriculum/page";
import { compileProsody } from "../prosody/prosody";
import { assertDocumentStream, type DocumentBlockInput, type DocumentStream } from "./stream";

/**
 * A page reading (the vision model's answer, already checked by server/ai/page.ts) as a document
 * stream. Headings, paragraphs, equations and diagrams map one to one. A paragraph that holds a
 * simple multiple choice question ("Which is a root? A) 2 B) 3") becomes an mcq block, so the
 * options are read one by one. The diagrams have no Tactile document yet: the Photo to Tactile job
 * adds it later, and until then the interceptor only describes them.
 */

/** Option markers: "A)", "(a)", "A." or "a." before a space, at the start or after a space. */
const MARKER = /(^|\s)\(?([A-Ha-h])[).]\s+/g;

/** A multiple choice question inside one paragraph, or null. Options must run A, B, C in order, at least two. */
export function detectMcq(text: string): { stem: string; options: { key: string; text: string }[] } | null {
  const marks: { key: string; upper: boolean; at: number; textAt: number }[] = [];
  for (const m of text.matchAll(MARKER)) {
    const letter = m[2]!;
    const key = letter.toUpperCase();
    const upper = letter === key;
    // Only a marker in sequence counts, and all markers must be of one case.
    if (key !== String.fromCharCode(65 + marks.length)) continue;
    if (marks.length && upper !== marks[0]!.upper) continue;
    marks.push({ key, upper, at: (m.index ?? 0) + m[1]!.length, textAt: (m.index ?? 0) + m[0].length });
  }
  if (marks.length < 2) return null;
  const stem = text.slice(0, marks[0]!.at).trim();
  if (!stem) return null;
  const options = marks.map((mark, i) => ({ key: mark.key, text: text.slice(mark.textAt, marks[i + 1]?.at ?? text.length).trim() }));
  if (options.some((o) => !o.text)) return null;
  return { stem, options };
}

const compiles = (source: string) => {
  try {
    compileProsody(source);
    return true;
  } catch {
    return false;
  }
};

/** Map a page reading to a document stream. Throws when the reading does not pass its own schema. */
export function fromPageReading(input: PageReading, id: string): DocumentStream {
  const reading = PageReading.parse(input);
  let headings = 0;
  let diagrams = 0;
  const blocks: DocumentBlockInput[] = reading.blocks.map((b, i): DocumentBlockInput => {
    const blockId = `${id}-${i + 1}`;
    switch (b.kind) {
      case "heading":
        // The first heading is the page's own title level; later ones are sections under it.
        return { kind: "heading", id: blockId, text: b.text, level: headings++ === 0 ? 1 : 2 };
      case "equation":
        return compiles(b.text) ? { kind: "math_equation", id: blockId, source: b.text } : { kind: "math_equation", id: blockId, source: b.text, spoken: speakable(b.text) };
      case "diagram":
        diagrams++;
        return { kind: "diagram_ref", id: blockId, diagramId: `${id}-diagram-${diagrams}`, description: b.text, ...(b.where ? { where: b.where } : {}) };
      case "text": {
        const mcq = detectMcq(b.text);
        return mcq ? { kind: "mcq", id: blockId, ...mcq } : { kind: "prose", id: blockId, text: b.text };
      }
    }
  });
  return assertDocumentStream({ id, title: reading.title, blocks });
}
