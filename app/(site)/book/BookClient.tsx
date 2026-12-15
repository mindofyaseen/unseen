"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BOOK_LIMITS, bookProgress, bookToHtml, bookToText, parsePageRange, runQueue, type Book, type BookPage } from "@unseen/curriculum/book";
import type { PageLesson } from "@unseen/curriculum/page";
import { postJson, uploadImage } from "@/app/reference/photo/pipeline";

/**
 * Textbook to audio book (F30, ADR-054). The PDF never leaves the browser: pdf.js draws each chosen
 * page, the picture is uploaded like a photo and read by the page reader (one AI job a page), two
 * pages at a time. Progress is spoken politely; the finished book downloads as accessible HTML or
 * plain text. Pages that fail can be read again.
 */

type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage>; destroy: () => Promise<void> };
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvas: HTMLCanvasElement; canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> };
};

class StopError extends Error {}

async function openPdf(file: File): Promise<PdfDoc> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  return (await pdfjs.getDocument({ data }).promise) as unknown as PdfDoc;
}

/** Draw one page at most 2048 pixels on its long side and return it as a JPEG file. */
async function pageImage(pdf: PdfDoc, n: number): Promise<File> {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(3, 2048 / Math.max(base.width, base.height)) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.88));
  return new File([blob], `page-${n}.jpg`, { type: "image/jpeg" });
}

const ERRORS: Record<string, string> = {
  rate_limited: "The daily limit of AI pages from this connection is reached. The pages read so far are kept; try the rest tomorrow.",
  daily_budget_reached: "Unseen's AI budget for today is used up. The pages read so far are kept; try the rest tomorrow.",
  unavailable: "Reading pages needs the server, which is not available here.",
};

export default function BookClient() {
  const [file, setFile] = useState<File | null>(null);
  const [pdf, setPdf] = useState<PdfDoc | null>(null);
  const [total, setTotal] = useState(0);
  const [range, setRange] = useState("");
  const [title, setTitle] = useState("");
  const [book, setBook] = useState<Book | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const live = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => () => void pdf?.destroy(), [pdf]);

  function say(text: string) {
    setMessage(text);
    if (!live.current) return;
    live.current.textContent = "";
    window.setTimeout(() => {
      if (live.current) live.current.textContent = text;
    }, 60);
  }

  async function choose(f: File | null) {
    setError("");
    setBook(null);
    setPdf(null);
    setTotal(0);
    setFile(f);
    if (!f) return;
    if (f.size > BOOK_LIMITS.maxBytes) return setError(`This PDF is larger than ${BOOK_LIMITS.maxBytes / 1_000_000} megabytes. Split it into chapters first.`);
    try {
      const doc = await openPdf(f);
      setPdf(doc);
      setTotal(doc.numPages);
      setTitle(f.name.replace(/\.pdf$/i, ""));
      setRange(doc.numPages <= BOOK_LIMITS.pagesPerRun ? "" : `1-${Math.min(10, doc.numPages)}`);
      say(`PDF opened: ${doc.numPages} page${doc.numPages === 1 ? "" : "s"}.`);
    } catch {
      setError("This file could not be opened as a PDF. If it is protected by a password, remove the password first.");
    }
  }

  const plan = pdf ? parsePageRange(range, total) : null;

  function update(page: number, patch: Partial<BookPage>) {
    setBook((b) => (b ? { ...b, pages: b.pages.map((p) => (p.page === page ? { ...p, ...patch } : p)) } : b));
  }

  async function readPages(pages: number[], base: Book) {
    if (!pdf) return;
    const ctrl = new AbortController();
    stop.current = ctrl;
    setRunning(true);
    let current = base;
    const set = (page: number, patch: Partial<BookPage>) => {
      current = { ...current, pages: current.pages.map((p) => (p.page === page ? { ...p, ...patch } : p)) };
      update(page, patch);
    };
    say(`Reading ${pages.length} page${pages.length === 1 ? "" : "s"}, two at a time. This takes about 20 seconds a page.`);
    await runQueue(
      pages,
      async (n) => {
        set(n, { status: "reading", error: undefined });
        const key = await uploadImage(await pageImage(pdf, n));
        const r = await postJson<{ lesson?: PageLesson; error?: string; httpStatus?: number }>("/api/ai/page", { imageKey: key });
        const code = r.data.error;
        if (code === "rate_limited" || code === "daily_budget_reached" || code === "unavailable") {
          ctrl.abort();
          throw new StopError(ERRORS[code]);
        }
        if (!r.ok || !r.data.lesson) throw new Error(code ?? "failed");
        return r.data.lesson;
      },
      {
        concurrency: BOOK_LIMITS.concurrency,
        signal: ctrl.signal,
        retry: (e) => !(e instanceof StopError),
        retryMs: 4000,
        onDone: (i, res) => {
          const n = pages[i]!;
          if (res.ok) set(n, { status: "done", lesson: res.value });
          else {
            set(n, { status: "failed", error: res.error instanceof StopError ? "stopped" : "could not be read" });
            if (res.error instanceof StopError) setError(res.error.message);
          }
          say(`Page ${n}: ${res.ok ? res.value.title : "not read"}. ${bookProgress(current)}`);
        },
      },
    );
    // Pages never started (a stop or the daily limit) go back to waiting, so they can be run later.
    current = { ...current, pages: current.pages.map((p) => (p.status === "reading" || p.status === "waiting" ? { ...p, status: p.status === "reading" ? "failed" : "waiting" } : p)) };
    setBook(current);
    setRunning(false);
    stop.current = null;
    say(ctrl.signal.aborted ? `Stopped. ${bookProgress(current)}` : `The book is ready. ${bookProgress(current)} Download it below.`);
  }

  function start(e: React.FormEvent) {
    e.preventDefault();
    if (!plan?.ok) return;
    const b: Book = { title: title.trim() || "My book", pages: plan.pages.map((page) => ({ page, status: "waiting" })) };
    setBook(b);
    setError("");
    void readPages(plan.pages, b);
  }

  function again() {
    if (!book) return;
    const redo = book.pages.filter((p) => p.status === "failed" || p.status === "waiting").map((p) => p.page);
    if (redo.length) void readPages(redo, book);
  }

  function download(kind: "html" | "txt") {
    if (!book) return;
    const blob = new Blob([kind === "html" ? bookToHtml(book) : bookToText(book)], { type: kind === "html" ? "text/html" : "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(book.title || "book").replace(/[^\w\- ]+/g, "").trim() || "book"}.${kind === "html" ? "html" : "txt"}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const done = book?.pages.filter((p) => p.status === "done").length ?? 0;
  const left = book?.pages.filter((p) => p.status === "failed" || p.status === "waiting").length ?? 0;

  return (
    <main id="main" className="class-main">
      <div ref={live} aria-live="polite" className="sr-only" />
      <nav aria-label="Breadcrumb" className="crumbs">
        <ol>
          <li>
            <Link href="/learn">Learn</Link>
          </li>
          <li>Textbook to audio book</li>
        </ol>
      </nav>

      <section className="class-hero" aria-labelledby="book-title">
        <p className="eyebrow">
          <span aria-hidden="true">[B]</span> Whole books
        </p>
        <h1 id="book-title" className="display">
          Textbook to audio book
        </h1>
        <p className="lede">
          Choose a textbook PDF and the pages you need. Each page is read in order: headings, paragraphs, equations in words and every diagram described, ready to explore by sound.
          Up to {BOOK_LIMITS.pagesPerRun} pages a run, two at a time, about 20 seconds a page. The PDF stays on your device; only the page pictures are read, and nothing
          is kept.
        </p>
      </section>

      {error && (
        <p role="alert" className="topic-note">
          {error}
        </p>
      )}

      <form onSubmit={start} className="topic-section" aria-labelledby="choose-title">
        <h2 id="choose-title">
          <span className="section-index" aria-hidden="true">
            01
          </span>
          Choose the PDF and pages
        </h2>
        <p className="form-row">
          <label htmlFor="book-file">Textbook PDF</label>
          <input id="book-file" type="file" accept="application/pdf,.pdf" onChange={(e) => void choose(e.target.files?.[0] ?? null)} disabled={running} />
        </p>
        {pdf && (
          <>
            <p className="form-row">
              <label htmlFor="book-name">Book title</label>
              <input id="book-name" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} disabled={running} />
            </p>
            <p className="form-row">
              <label htmlFor="book-pages">Pages</label>
              <input id="book-pages" value={range} onChange={(e) => setRange(e.target.value)} placeholder={`all ${total}`} aria-describedby="pages-help" disabled={running} />
              <span id="pages-help" className="topic-note">
                This PDF has {total} pages. Write pages like 1-5, 8. Leave empty for all. At most {BOOK_LIMITS.pagesPerRun} at a time; each page counts as one AI page toward the
                daily limit.
              </span>
            </p>
            {plan && !plan.ok && <p className="topic-note">{plan.error}</p>}
            <p className="runner-actions">
              <button type="submit" className="btn btn-primary" disabled={running || !plan?.ok} data-magnetic>
                {plan?.ok ? `Read ${plan.pages.length} page${plan.pages.length === 1 ? "" : "s"}` : "Read the pages"}
              </button>
              {running && (
                <button type="button" className="btn btn-ghost" onClick={() => stop.current?.abort()}>
                  Stop after the pages being read
                </button>
              )}
            </p>
          </>
        )}
        {!file && <p className="topic-note">Only PDF files. A scanned book works too: each page is read from its picture.</p>}
      </form>

      {book && (
        <section className="topic-section" aria-labelledby="pages-title">
          <h2 id="pages-title">
            <span className="section-index" aria-hidden="true">
              02
            </span>
            {book.title}
          </h2>
          <p className="topic-note">{message || bookProgress(book)}</p>
          <p className="runner-actions">
            <button type="button" className="btn btn-primary" onClick={() => download("html")} disabled={done === 0}>
              Download the book (HTML)
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => download("txt")} disabled={done === 0}>
              Download as text
            </button>
            {!running && left > 0 && (
              <button type="button" className="btn btn-ghost" onClick={again}>
                Read the {left} remaining page{left === 1 ? "" : "s"}
              </button>
            )}
          </p>
          <ol className="practice-list">
            {book.pages.map((p) => (
              <li key={p.page} className="practice-item">
                <h3>
                  Page {p.page}
                  {p.lesson ? `: ${p.lesson.title}` : ""}
                </h3>
                <p className="practice-record">
                  {p.status === "done"
                    ? `Read. ${p.lesson!.steps.length} parts, ${p.lesson!.diagrams.length} diagram${p.lesson!.diagrams.length === 1 ? "" : "s"}.`
                    : p.status === "reading"
                      ? "Reading now."
                      : p.status === "failed"
                        ? "Not read. It will be tried again with the remaining pages."
                        : "Waiting."}
                </p>
                {p.lesson && (
                  <details>
                    <summary>Show page {p.page}</summary>
                    {p.lesson.steps.map((s, i) =>
                      s.kind === "heading" ? (
                        <h4 key={i}>{s.say}</h4>
                      ) : (
                        <p key={i}>
                          {s.kind === "equation" ? "Equation: " : s.kind === "diagram" ? `Diagram ${s.diagram + 1}: ` : ""}
                          {s.say}
                        </p>
                      ),
                    )}
                    {p.lesson.diagrams.length > 0 && (
                      <p className="topic-note">
                        To explore a diagram by sound, take a photo of the page in <Link href="/reference/page-lesson">Page to lesson</Link>.
                      </p>
                    )}
                  </details>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}
