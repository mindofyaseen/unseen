import { z } from "zod";
import { speakable } from "@unseen/engine";
import { matchTopic } from "./index";

/**
 * Whole textbook page to an audio lesson (product review idea D, ADR-037).
 *
 * A vision model reads one photo of a page into blocks in reading order: headings, text,
 * equations written out in words, and diagrams described by what they show and where they are.
 * This module is the pure half: the schema the model's answer must pass, and the lesson built
 * from it. Each diagram is then converted by the normal Photo to Tactile job, told which part of
 * the page to read. The question at the end comes from the curriculum, never from the model.
 */

export const PAGE_LIMITS = { blocks: 40, text: 1200, diagrams: 4 } as const;

export const PageBlock = z.object({
  kind: z.enum(["heading", "text", "equation", "diagram"]),
  /** Heading or paragraph text; an equation written in words; for a diagram, what it shows. */
  text: z.string().trim().min(1).max(PAGE_LIMITS.text),
  /** For a diagram: where it is on the page, for example "top right" or "below the second paragraph". */
  where: z.string().trim().max(80).optional(),
});
export type PageBlock = z.infer<typeof PageBlock>;

export const PageReading = z.object({
  title: z.string().trim().min(1).max(120),
  /** "math", "physics", "chemistry" or another subject word, when the page says. */
  subject: z.string().trim().max(40).optional(),
  blocks: z.array(PageBlock).min(1).max(PAGE_LIMITS.blocks),
});
export type PageReading = z.infer<typeof PageReading>;

export type LessonStep =
  | { kind: "heading" | "text" | "equation"; say: string }
  | { kind: "diagram"; say: string; diagram: number };

export interface PageLesson {
  title: string;
  steps: LessonStep[];
  /** The diagrams to convert, in reading order. Index matches `LessonStep.diagram`. */
  diagrams: { description: string; where?: string; hint: string }[];
  /** The closest curriculum topic and its first practice question, if one matches the page. */
  practice: { topicId: string; title: string; question: string } | null;
  /** Diagrams past the limit are described in words only. */
  skippedDiagrams: number;
}

/** The hint the Photo to Tactile job gets, so it reads one diagram and ignores the rest of the page (at most 500 characters). */
export function diagramHint(description: string, where?: string): string {
  const place = where ? ` It is ${where} on the page.` : "";
  return `This photo is a whole textbook page. Convert only one diagram: ${description.slice(0, 300)}.${place} Ignore the text and any other diagram.`.slice(0, 500);
}

/** Build the audio lesson from a validated page reading. */
export function buildPageLesson(reading: PageReading): PageLesson {
  const steps: LessonStep[] = [];
  const diagrams: PageLesson["diagrams"] = [];
  let skipped = 0;
  for (const b of reading.blocks) {
    if (b.kind === "diagram") {
      if (diagrams.length >= PAGE_LIMITS.diagrams) {
        skipped++;
        steps.push({ kind: "text", say: `A diagram: ${speakable(b.text)}` });
        continue;
      }
      diagrams.push({ description: b.text, where: b.where, hint: diagramHint(b.text, b.where) });
      steps.push({ kind: "diagram", say: `Diagram ${diagrams.length}: ${speakable(b.text)}`, diagram: diagrams.length - 1 });
    } else if (b.kind === "equation") steps.push({ kind: "equation", say: `Equation: ${speakable(b.text)}` });
    // Inline math in prose ("y = ax^2 + c") is spoken too; plain sentences pass through unchanged.
    else steps.push({ kind: b.kind, say: speakable(b.text) });
  }
  const query = [reading.subject ?? "", reading.title, ...reading.blocks.filter((b) => b.kind === "heading").map((b) => b.text)].join(" ");
  const topic = matchTopic(query);
  const question = topic?.practice[0]?.task.prompt;
  return {
    title: reading.title,
    steps,
    diagrams,
    practice: topic && question ? { topicId: topic.id, title: topic.title, question } : null,
    skippedDiagrams: skipped,
  };
}
