import { PAGE_LIMITS, type PageLesson, type PageReading } from "@unseen/curriculum/page";
import { toHandwrittenBlocks, evaluateHandwriting } from "@/core/v2/ingest";
import { assertDocumentStream, fromPageReading, type DocumentBlock, type DocumentStream } from "@/core/v2/reader";

/**
 * The page route (/api/ai/page) answers with a lesson, not the raw reading. This turns the lesson
 * back into a reading so `fromPageReading` can build the stream. The spoken prefixes the lesson
 * adds ("Equation: ", "Diagram 1: ") are taken off, because the reader adds its own.
 */
export function lessonToReading(lesson: PageLesson): PageReading {
  const cut = (t: string) => t.trim().slice(0, PAGE_LIMITS.text) || "(empty)";
  const blocks = lesson.steps.slice(0, PAGE_LIMITS.blocks).map((step): PageReading["blocks"][number] => {
    if (step.kind === "diagram") {
      const d = lesson.diagrams[step.diagram];
      return { kind: "diagram", text: cut(d?.description ?? step.say.replace(/^Diagram \d+:\s*/, "")), ...(d?.where ? { where: d.where.slice(0, 80) } : {}) };
    }
    if (step.kind === "equation") return { kind: "equation", text: cut(step.say.replace(/^Equation:\s*/, "")) };
    return { kind: step.kind, text: cut(step.say) };
  });
  return { title: lesson.title.slice(0, 120) || "Page", blocks: blocks.length ? blocks : [{ kind: "text", text: "This page had no words to read." }] };
}

/**
 * One page as stream blocks. A handwritten page is checked part by part: a part that needs a
 * teacher's check is read as the unclear note line, never guessed.
 */
export function pageBlocks(lesson: PageLesson, id: string, handwritten: boolean): DocumentBlock[] {
  const reading = lessonToReading(lesson);
  if (!handwritten) return fromPageReading(reading, id).blocks;
  const blocks = toHandwrittenBlocks(evaluateHandwriting(reading), `${id}-note`);
  return assertDocumentStream({ id, title: reading.title, blocks: blocks.length ? blocks : [{ kind: "prose", text: "This page had no words to read." }] }).blocks;
}

/** Many pages as one stream, in page order, with a heading per page when there is more than one. */
export function joinPages(id: string, title: string, pages: { page: number; blocks: DocumentBlock[] }[]): DocumentStream {
  const blocks = pages.flatMap((p) => (pages.length > 1 ? [{ kind: "heading" as const, id: `${id}-page-${p.page}`, text: `Page ${p.page}`, level: 2 }, ...p.blocks] : p.blocks));
  return assertDocumentStream({ id, title: title.slice(0, 200) || "Document", blocks });
}

/** A stable stream id from a file, so the saved place survives a reload of the same file. */
export function streamIdFor(kind: string, file: { name: string; size: number }, extra = ""): string {
  const name = file.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `${kind}-${name || "file"}-${file.size}${extra ? `-${extra}` : ""}`.slice(0, 120);
}
