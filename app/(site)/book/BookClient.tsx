"use client";

import { KEPT_DAYS, keptFor } from "@/app/(site)/privacy/retention";
import { named } from "@/components/ui/named";
import { PAGES } from "@/components/page/pages";
import { useEffect, useRef, useState } from "react";
import {
  BOOK_LIMITS,
  bookToHtml,
  bookToText,
  parsePageRange,
  runQueue,
  type Book,
  type BookPage,
} from "@unseen/curriculum/book";
import type { PageLesson } from "@unseen/curriculum/page";
import { downloadScope, progressLine } from "@/components/make/bookLines";
import { BudgetNotice } from "@/components/make/BudgetNotice";
import { PipelineError, errorWords, isBudget } from "@/components/make/errors";
import { openPdf, pageImage, type PdfDoc } from "@/components/make/pdf";
import { readPage, uploadImage } from "@/components/make/pipeline";
import { useReadAloud } from "@/components/make/useReadAloud";
import { useSpeaker } from "@/components/learn/useSpeaker";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import s from "@/components/page/paper.module.css";
import m from "@/components/make/make.module.css";

class StopError extends Error {}

/** One page as spoken text: its number, title and parts in order. */
const pageText = (p: BookPage) =>
  p.lesson
    ? `Page ${p.page}. ${p.lesson.title}. ${p.lesson.steps.map((x) => x.say).join(" ")}`
    : "";

/**
 * Textbook to audio book (design plan, "07 Audio book"; F30). PDF file, Book title (suggested from
 * the file name), First page and Last page, then Read the pages. One text line tells the processing;
 * Stop after current pages finishes those first. Ready pages form a numbered index with Play, Pause,
 * Previous page and Next page by the current page, apart from the processing line. Downloads name
 * their range and omissions. Leaving the tab stops the job and keeps nothing, and the page says so.
 */
export function BookClient() {
  const { regions, say } = useSpeaker();
  const [file, setFile] = useState<File | null>(null);
  const [pdf, setPdf] = useState<PdfDoc | null>(null);
  const [total, setTotal] = useState(0);
  const [title, setTitle] = useState("");
  const [first, setFirst] = useState("1");
  const [last, setLast] = useState("1");
  const [book, setBook] = useState<Book | null>(null);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [state, setState] = useState<RequestState>(IDLE);
  const [budget, setBudget] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  const ready = book?.pages.filter((p) => p.status === "done") ?? [];
  const reader = useReadAloud(ready.map(pageText));
  const listening = ready[reader.at];

  useEffect(() => () => void pdf?.destroy(), [pdf]);
  // Leaving stops the job and keeps nothing, so the browser asks first while pages are being read.
  useEffect(() => {
    if (!running) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", hold);
    return () => removeEventListener("beforeunload", hold);
  }, [running]);

  async function choose(f: File | null) {
    setState(IDLE);
    setBook(null);
    setPdf(null);
    setTotal(0);
    setFile(f);
    if (!f) return;
    if (f.size > BOOK_LIMITS.maxBytes)
      return setState({
        kind: "error",
        message: `This PDF is larger than ${BOOK_LIMITS.maxBytes / 1_000_000} megabytes. Split it into chapters first.`,
        fix: { href: "#book-file", label: "Choose another file" },
      });
    try {
      const doc = await openPdf(f);
      setPdf(doc);
      setTotal(doc.numPages);
      setTitle(f.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " "));
      setFirst("1");
      setLast(String(Math.min(doc.numPages, 10)));
      say(`PDF opened: ${doc.numPages} page${doc.numPages === 1 ? "" : "s"}.`);
    } catch {
      setState({
        kind: "error",
        message:
          "This file could not be opened as a PDF. If it has a password, remove it first.",
        fix: { href: "#book-file", label: "Choose another file" },
      });
    }
  }

  const plan = pdf
    ? parsePageRange(`${first.trim()}-${last.trim()}`, total)
    : null;

  async function readPages(pages: number[], base: Book) {
    if (!pdf) return;
    const ctrl = new AbortController();
    stop.current = ctrl;
    setRunning(true);
    setStopping(false);
    setBudget(null);
    let current = base;
    const set = (page: number, patch: Partial<BookPage>) => {
      current = {
        ...current,
        pages: current.pages.map((p) =>
          p.page === page ? { ...p, ...patch } : p,
        ),
      };
      setBook(current);
    };
    say(
      `Reading ${pages.length} page${pages.length === 1 ? "" : "s"}, two at a time, about 20 seconds a page.`,
    );
    await runQueue(
      pages,
      async (n) => {
        set(n, { status: "reading", error: undefined });
        const key = await uploadImage(await pageImage(pdf, n));
        try {
          return await readPage<PageLesson>(key);
        } catch (error) {
          const down =
            error instanceof PipelineError && error.code === "unavailable";
          if (isBudget(error) || down) {
            ctrl.abort();
            throw new StopError(errorWords(error));
          }
          throw error;
        }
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
            set(n, { status: "failed", error: "could not be read" });
            if (res.error instanceof StopError) setBudget(res.error.message);
          }
        },
      },
    );
    // Pages never started go back to waiting, so Read remaining pages can take them.
    current = {
      ...current,
      pages: current.pages.map((p) =>
        p.status === "reading" ? { ...p, status: "failed" } : p,
      ),
    };
    setBook(current);
    setRunning(false);
    setStopping(false);
    stop.current = null;
    const line = progressLine(current);
    setState({
      kind: "done",
      label: ctrl.signal.aborted ? "Stopped" : "Finished",
      detail: line,
    });
    say(`${ctrl.signal.aborted ? "Stopped." : "Finished."} ${line}`);
  }

  function start(e: React.FormEvent) {
    e.preventDefault();
    if (!plan?.ok) return;
    const b: Book = {
      title: title.trim() || "My book",
      pages: plan.pages.map((page) => ({ page, status: "waiting" })),
    };
    setBook(b);
    setState(IDLE);
    void readPages(plan.pages, b);
  }

  function again(only?: number) {
    if (!book) return;
    const redo = only
      ? [only]
      : book.pages
          .filter((p) => p.status === "failed" || p.status === "waiting")
          .map((p) => p.page);
    if (redo.length) void readPages(redo, book);
  }

  function download(kind: "html" | "txt") {
    if (!book) return;
    const blob = new Blob(
      [kind === "html" ? bookToHtml(book) : bookToText(book)],
      { type: kind === "html" ? "text/html" : "text/plain" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(book.title || "book").replace(/[^\w\- ]+/g, "").trim() || "book"}.${kind === "html" ? "html" : "txt"}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setState({ kind: "done", label: "Download started", detail: a.download });
  }

  const left =
    book?.pages.filter((p) => p.status === "failed" || p.status === "waiting")
      .length ?? 0;
  return (
    <main id="main" className={s.main}>
      {regions}
      <p className={s.eyebrow}>{PAGES.equation.title}</p>
      <h1 className={s.title}>{PAGES.book.title}</h1>
      <p className={s.lede}>
        Choose the pages of a textbook PDF that you want to hear. Unseen reads
        the text, says the equations in words and describes every diagram.
      </p>
      {/* Said before a file is chosen too: the persona simulator found a teacher who could not learn the limit. */}
      <p id="book-limits" className={s.muted}>
        One run reads at most {BOOK_LIMITS.pagesPerRun} pages, from a PDF of
        up to {BOOK_LIMITS.maxBytes / 1_000_000} megabytes.
      </p>

      <form className={m.compose} onSubmit={start} aria-label="The book">
        <label className={s.field}>
          PDF file
          <input
            id="book-file"
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => void choose(e.target.files?.[0] ?? null)}
            disabled={running}
            aria-describedby="book-limits"
          />
        </label>
        {!file && (
          <p className={s.muted}>
            The PDF stays on this device. Only the pictures of the pages you
            choose are sent to be read, and those are deleted after{" "}
            {keptFor(KEPT_DAYS.picture)}.
          </p>
        )}
        {pdf && (
          <>
            <label className={s.field}>
              Book title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                disabled={running}
              />
            </label>
            <div className={m.ranges}>
              <label className={s.field}>
                First page
                <input
                  id="book-first"
                  inputMode="numeric"
                  className="mono"
                  value={first}
                  onChange={(e) => setFirst(e.target.value)}
                  disabled={running}
                  aria-describedby="book-range"
                />
              </label>
              <label className={s.field}>
                Last page
                <input
                  id="book-last"
                  inputMode="numeric"
                  className="mono"
                  value={last}
                  onChange={(e) => setLast(e.target.value)}
                  disabled={running}
                  aria-describedby="book-range"
                />
              </label>
            </div>
            <p id="book-range" className={s.muted}>
              Page numbers count the pages of the PDF file from 1 to {total},
              not the numbers printed on them. At most {BOOK_LIMITS.pagesPerRun}{" "}
              pages at a time.
            </p>
            {plan && !plan.ok && <p className={m.fieldError}>{plan.error}</p>}
            <p className={s.row}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={running || !plan?.ok}
              >
                {plan?.ok
                  ? `Read the pages (${plan.pages.length})`
                  : "Read the pages"}
              </button>
              {running && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={stopping}
                  onClick={() => {
                    stop.current?.abort();
                    setStopping(true);
                  }}
                >
                  {stopping
                    ? "Finishing current pages"
                    : "Stop after current pages"}
                </button>
              )}
            </p>
            {running && (
              <p className={s.muted}>
                Stopping lets the pages being read now finish. Leaving or
                closing this tab stops everything and keeps nothing, so download
                what is ready first.
              </p>
            )}
          </>
        )}
        <RequestStatus state={state} />
        {budget && <BudgetNotice message={budget} />}
      </form>

      {book && (
        <section className={s.section} aria-labelledby="book-h">
          <h2 id="book-h" className={s.h2}>
            {book.title}
          </h2>
          <p className={m.progress} role="status">
            {progressLine(book)}
          </p>

          {ready.length > 0 && (
            <div className={m.reader} role="group" aria-label="Listening">
              <h3 className={s.h3}>
                {listening
                  ? `Listening: page ${listening.page}, ${listening.lesson?.title}`
                  : "Listening"}
              </h3>
              <p className={s.row}>
                {reader.playing ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={reader.pause}
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={reader.play}
                  >
                    Play
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={reader.previous}
                  disabled={reader.at === 0}
                >
                  Previous page
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={reader.next}
                  disabled={reader.at >= ready.length - 1}
                >
                  Next page
                </button>
              </p>
            </div>
          )}

          <ol className={m.pages} aria-label="Pages">
            {book.pages.map((p) => (
              <li
                key={p.page}
                data-status={p.status}
                aria-current={listening?.page === p.page ? "true" : undefined}
              >
                <p className={s.rowTitle}>
                  Page {p.page}
                  {p.lesson ? `: ${p.lesson.title}` : ""}
                </p>
                <p className={s.rowMeta}>
                  {p.status === "done"
                    ? `Ready. ${p.lesson!.steps.length} parts, ${p.lesson!.diagrams.length} diagram${p.lesson!.diagrams.length === 1 ? "" : "s"}.`
                    : p.status === "reading"
                      ? "Reading now."
                      : p.status === "failed"
                        ? "Not read."
                        : "Waiting."}
                  {p.status === "failed" && !running && (
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => again(p.page)}
                      {...named("Read it again", `page ${p.page}`)}
                    />
                  )}
                </p>
              </li>
            ))}
          </ol>

          <p className={s.row}>
            {!running && left > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => again()}
              >
                Read remaining pages ({left})
              </button>
            )}
          </p>
          {ready.length > 0 && (
            <div className={m.downloads}>
              <p className={s.muted}>
                Reading files of {downloadScope(book)}. They hold the words, not
                a sound recording.
              </p>
              <p className={s.row}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => download("html")}
                >
                  Download HTML
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => download("txt")}
                >
                  Download text
                </button>
              </p>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
