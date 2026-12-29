import { BOOK_LIMITS } from "@unseen/curriculum/book";
import type { PageLesson } from "@unseen/curriculum/page";
import { errorWords, isBudget, PipelineError } from "@/components/make/errors";
import { openPdf, pageImage, type PdfDoc } from "@/components/make/pdf";
import { readPage, uploadImage } from "@/components/make/pipeline";
import { parseWhatsApp, toDocumentStream } from "@/core/v2/ingest";
import { ResumeStateSchema, type DocumentBlock, type DocumentStream, type ResumeState } from "@/core/v2/reader";
import { joinPages, pageBlocks, streamIdFor } from "./lesson";

/** Limits of the reader's own sources. The PDF limits are the audio book's. */
export const READER_LIMITS = { pdfBytes: BOOK_LIMITS.maxBytes, pages: BOOK_LIMITS.pagesPerRun, photoBytes: 20_000_000, chatBytes: 5_000_000 } as const;

/** A calm failure the page says aloud, and whether it ends the run (budget or limit). */
export class ReaderSourceError extends Error {
  constructor(
    message: string,
    readonly stops = false,
  ) {
    super(message);
  }
}

const mb = (bytes: number) => `${bytes / 1_000_000} megabytes`;

/** The words for a failed page call: budget reached (503), rate limit (429) or the server away. */
export function failure(error: unknown): ReaderSourceError {
  if (error instanceof ReaderSourceError) return error;
  const stops = isBudget(error) || (error instanceof PipelineError && error.code === "unavailable");
  return new ReaderSourceError(errorWords(error, "This page could not be read. Try again in a moment."), stops);
}

/** A photo of a page, read by the page route. */
export async function readPhoto(file: File, handwritten: boolean): Promise<DocumentStream> {
  if (file.size > READER_LIMITS.photoBytes) throw new ReaderSourceError(`This photo is larger than ${mb(READER_LIMITS.photoBytes)}. Choose a smaller picture.`);
  const id = streamIdFor(handwritten ? "notes" : "photo", file);
  try {
    const lesson = await readPage<PageLesson>(await uploadImage(file));
    return joinPages(id, lesson.title, [{ page: 1, blocks: pageBlocks(lesson, `${id}-p1`, handwritten) }]);
  } catch (error) {
    throw failure(error);
  }
}

/** Opens a PDF within the audio book's size limit. */
export async function openReaderPdf(file: File): Promise<PdfDoc> {
  if (file.size > READER_LIMITS.pdfBytes) throw new ReaderSourceError(`This PDF is larger than ${mb(READER_LIMITS.pdfBytes)}. Split it into chapters first.`);
  try {
    return await openPdf(file);
  } catch {
    throw new ReaderSourceError("This file could not be opened as a PDF. If it has a password, remove it first.");
  }
}

/**
 * The chosen PDF pages, one page call each and in order, joined into one stream. A budget or rate
 * limit stops the run; the pages read so far are kept and the page says which were missed.
 */
export async function readPdfPages(file: File, pdf: PdfDoc, pages: number[], onProgress: (line: string) => void, signal: AbortSignal): Promise<{ stream: DocumentStream | null; missed: number[]; stopped: string | null }> {
  const id = streamIdFor("pdf", file, `${pages[0]}-${pages.at(-1)}`);
  const done: { page: number; blocks: DocumentBlock[] }[] = [];
  const missed: number[] = [];
  let stopped: string | null = null;
  for (const [i, n] of pages.entries()) {
    if (signal.aborted || stopped) {
      missed.push(n);
      continue;
    }
    onProgress(`Reading page ${n}, ${i + 1} of ${pages.length}.`);
    try {
      const lesson = await readPage<PageLesson>(await uploadImage(await pageImage(pdf, n)));
      done.push({ page: n, blocks: pageBlocks(lesson, `${id}-p${n}`, false) });
    } catch (error) {
      const f = failure(error);
      missed.push(n);
      if (f.stops) stopped = f.message;
    }
  }
  const title = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ");
  return { stream: done.length ? joinPages(id, title, done) : null, missed, stopped };
}

/** A WhatsApp chat export, read on this device only. Nothing is sent. */
export async function readChat(file: File): Promise<DocumentStream> {
  if (file.size > READER_LIMITS.chatBytes) throw new ReaderSourceError(`This chat is larger than ${mb(READER_LIMITS.chatBytes)}. Export it without media, or a shorter time.`);
  const chat = parseWhatsApp(await file.text());
  if (!chat.messages.length) throw new ReaderSourceError("No messages were found in this file. Choose the .txt file from Export chat in WhatsApp.");
  return toDocumentStream(chat, { id: streamIdFor("chat", file), title: file.name.replace(/\.txt$/i, "") });
}

/** The saved place for a stream, kept on this device only. */
const KEY = (id: string) => `unseen.reader.${id}`;

export function loadPlace(id: string): ResumeState | null {
  try {
    const raw = localStorage.getItem(KEY(id));
    const parsed = raw ? ResumeStateSchema.safeParse(JSON.parse(raw)) : null;
    return parsed?.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function savePlace(state: ResumeState): void {
  try {
    localStorage.setItem(KEY(state.streamId), JSON.stringify(state));
  } catch {
    // Private windows may refuse storage; reading still works.
  }
}
