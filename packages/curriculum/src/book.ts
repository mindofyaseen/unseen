import type { PageLesson } from "./page";

/**
 * Textbook to audio book (F30, ADR-054), the pure half. A PDF is split into page images in the
 * browser; each page goes through the same guarded, budgeted page reader as a single photo
 * (ADR-037), a few at a time, and the lessons are put together as one book with a table of
 * contents. The book can be saved as an accessible HTML file or plain text, with headings a
 * screen reader can jump between. Nothing about the book is stored on the server.
 */

export const BOOK_LIMITS = {
  /** Most pages in one run: each page is one AI job against the daily cap. */
  pagesPerRun: 30,
  /** Largest PDF the browser opens. */
  maxBytes: 60_000_000,
  /** Pages read at the same time. */
  concurrency: 2,
} as const;

export interface BookPage {
  /** Page number in the PDF, from 1. */
  page: number;
  status: "waiting" | "reading" | "done" | "failed";
  lesson?: PageLesson;
  error?: string;
}

export interface Book {
  title: string;
  pages: BookPage[];
}

/**
 * Pages from a typed range such as "1-5, 8, 10 to 12" within a PDF of `total` pages, in order and
 * without repeats. Returns an error in words when the range cannot be used.
 */
export function parsePageRange(text: string, total: number): { ok: true; pages: number[] } | { ok: false; error: string } {
  const clean = text.trim().toLowerCase();
  if (!clean || clean === "all") {
    if (total > BOOK_LIMITS.pagesPerRun) return { ok: false, error: `This PDF has ${total} pages. Choose at most ${BOOK_LIMITS.pagesPerRun}, for example 1-${BOOK_LIMITS.pagesPerRun}.` };
    return { ok: true, pages: Array.from({ length: total }, (_, i) => i + 1) };
  }
  const set = new Set<number>();
  for (const part of clean.split(/[,;]+/)) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(\d+)\s*(?:-|to|2013)\s*(\d+)$/.exec(p) ?? /^(\d+)$/.exec(p);
    if (!m) return { ok: false, error: `"${part.trim()}" is not a page or a range. Write pages like 1-5, 8.` };
    const a = Number(m[1]);
    const b = Number(m[2] ?? m[1]);
    if (a < 1 || b < 1 || a > total || b > total) return { ok: false, error: `This PDF has pages 1 to ${total}.` };
    for (let n = Math.min(a, b); n <= Math.max(a, b); n++) set.add(n);
  }
  if (set.size === 0) return { ok: false, error: "Choose at least one page." };
  if (set.size > BOOK_LIMITS.pagesPerRun) return { ok: false, error: `That is ${set.size} pages. Choose at most ${BOOK_LIMITS.pagesPerRun} at a time.` };
  return { ok: true, pages: [...set].sort((x, y) => x - y) };
}

/**
 * Run `work` on every item, `concurrency` at a time, in order of start. A failed item is retried
 * once after `retryMs` when `retry` says so (a busy AI service), then marked failed; the run goes on.
 * Stops starting new items when `signal` is aborted.
 */
export async function runQueue<T, R>(
  items: readonly T[],
  work: (item: T, index: number) => Promise<R>,
  options: {
    concurrency?: number;
    retry?: (error: unknown) => boolean;
    retryMs?: number;
    signal?: AbortSignal;
    onDone?: (index: number, result: { ok: true; value: R } | { ok: false; error: unknown }) => void;
    wait?: (ms: number) => Promise<void>;
  } = {},
): Promise<({ ok: true; value: R } | { ok: false; error: unknown } | null)[]> {
  const results: ({ ok: true; value: R } | { ok: false; error: unknown } | null)[] = items.map(() => null);
  const wait = options.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let next = 0;
  const lane = async () => {
    while (next < items.length && !options.signal?.aborted) {
      const i = next++;
      let outcome: { ok: true; value: R } | { ok: false; error: unknown };
      try {
        outcome = { ok: true, value: await work(items[i]!, i) };
      } catch (error) {
        if (options.retry?.(error) && !options.signal?.aborted) {
          await wait(options.retryMs ?? 5000);
          try {
            outcome = { ok: true, value: await work(items[i]!, i) };
          } catch (again) {
            outcome = { ok: false, error: again };
          }
        } else outcome = { ok: false, error };
      }
      results[i] = outcome;
      options.onDone?.(i, outcome);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(options.concurrency ?? BOOK_LIMITS.concurrency, items.length)) }, lane));
  return results;
}

/** The progress line a student hears: "Page 3 of 10 read. 1 failed." */
export function bookProgress(book: Book): string {
  const done = book.pages.filter((p) => p.status === "done").length;
  const failed = book.pages.filter((p) => p.status === "failed").length;
  const total = book.pages.length;
  const left = total - done - failed;
  return `${done} of ${total} page${total === 1 ? "" : "s"} read.${failed ? ` ${failed} failed.` : ""}${left === 0 ? " Finished." : ""}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The book as one accessible HTML file: a title, a table of contents and one section per page with
 * real headings, so a screen reader can move page by page and heading by heading. Every word from
 * a page is escaped: it is text from a model and is never markup.
 */
export function bookToHtml(book: Book): string {
  const done = book.pages.filter((p) => p.status === "done" && p.lesson);
  const toc = done.map((p) => `<li><a href="#page-${p.page}">Page ${p.page}: ${esc(p.lesson!.title)}</a></li>`).join("\n");
  const sections = done
    .map((p) => {
      const l = p.lesson!;
      const body = l.steps
        .map((s) => {
          if (s.kind === "heading") return `<h3>${esc(s.say)}</h3>`;
          if (s.kind === "equation") return `<p class="equation"><strong>Equation:</strong> ${esc(s.say)}</p>`;
          if (s.kind === "diagram") return `<aside class="diagram"><p><strong>Diagram ${s.diagram + 1}:</strong> ${esc(s.say)}</p></aside>`;
          return `<p>${esc(s.say)}</p>`;
        })
        .join("\n");
      const practice = l.practice ? `<p class="practice"><strong>Practice on Unseen:</strong> ${esc(l.practice.title)}. ${esc(l.practice.question)}</p>` : "";
      return `<section id="page-${p.page}" aria-labelledby="page-${p.page}-h">\n<h2 id="page-${p.page}-h">Page ${p.page}: ${esc(l.title)}</h2>\n${body}\n${practice}\n</section>`;
    })
    .join("\n");
  const failed = book.pages.filter((p) => p.status === "failed").map((p) => p.page);
  const note = failed.length ? `<p>Pages not read: ${failed.join(", ")}. Run them again on Unseen.</p>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(book.title)}</title>
<style>body{font:1.125rem/1.6 system-ui,sans-serif;max-width:44rem;margin:2rem auto;padding:0 1rem}aside{border-left:4px solid #888;padding-left:1rem}.equation{font-family:ui-monospace,monospace}</style>
</head>
<body>
<main>
<h1>${esc(book.title)}</h1>
<p>Made with Unseen from ${done.length} page${done.length === 1 ? "" : "s"}. Each page is a section with its own heading.</p>
<nav aria-label="Contents"><h2>Contents</h2><ol>
${toc}
</ol></nav>
${note}
${sections}
</main>
</body>
</html>
`;
}

/** The book as plain text, for a Braille notetaker or a text to speech app. */
export function bookToText(book: Book): string {
  const lines = [book.title, ""];
  for (const p of book.pages) {
    if (p.status !== "done" || !p.lesson) continue;
    lines.push(`Page ${p.page}: ${p.lesson.title}`, "");
    for (const s of p.lesson.steps) lines.push(s.kind === "diagram" ? `Diagram ${s.diagram + 1}: ${s.say}` : s.kind === "equation" ? `Equation: ${s.say}` : s.say);
    if (p.lesson.practice) lines.push(`Practice: ${p.lesson.practice.title}. ${p.lesson.practice.question}`);
    lines.push("");
  }
  return lines.join("\n");
}
