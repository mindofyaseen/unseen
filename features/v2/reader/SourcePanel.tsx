"use client";

import { useRef, useState } from "react";
import { parsePageRange } from "@unseen/curriculum/book";
import type { PdfDoc } from "@/components/make/pdf";
import type { DocumentStream } from "@/core/v2/reader";
import { sampleStream } from "./sample";
import { READER_LIMITS, ReaderSourceError, openReaderPdf, readChat, readPdfPages, readPhoto } from "./sources";
import s from "../lab/v2.module.css";

interface Props {
  onStream: (stream: DocumentStream) => void;
  /** Says a calm line through the page's polite live region (and the voice, when it is on). */
  say: (text: string) => void;
}

/** File fields keep their native look but never push a phone screen sideways. */
const FILE = { maxWidth: "100%" } as const;

const words = (e: unknown) => (e instanceof ReaderSourceError ? e.message : "Something went wrong. Try again in a moment.");

/** The four ways in: the built in sample, a PDF, a photo of a page and a WhatsApp chat export. */
export function SourcePanel({ onStream, say }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ file: File; doc: PdfDoc } | null>(null);
  const [first, setFirst] = useState("1");
  const [last, setLast] = useState("1");
  const [handwritten, setHandwritten] = useState(false);
  const stop = useRef<AbortController | null>(null);

  const run = async (line: string, work: () => Promise<DocumentStream | null>) => {
    setBusy(line);
    say(line);
    try {
      const stream = await work();
      if (stream) onStream(stream);
    } catch (e) {
      say(words(e));
    } finally {
      setBusy(null);
    }
  };

  const choosePdf = async (file: File | undefined) => {
    setPdf(null);
    if (!file) return;
    try {
      const doc = await openReaderPdf(file);
      setPdf({ file, doc });
      setFirst("1");
      setLast(String(Math.min(doc.numPages, 5)));
      say(`PDF opened: ${doc.numPages} page${doc.numPages === 1 ? "" : "s"}. Choose the pages, then Read the pages.`);
    } catch (e) {
      say(words(e));
    }
  };

  const readPdf = () => {
    if (!pdf) return;
    const plan = parsePageRange(`${first.trim()}-${last.trim()}`, pdf.doc.numPages);
    if (!plan.ok) return say(plan.error);
    const ctrl = new AbortController();
    stop.current = ctrl;
    void run(`Reading ${plan.pages.length} page${plan.pages.length === 1 ? "" : "s"}, about 20 seconds a page.`, async () => {
      const r = await readPdfPages(pdf.file, pdf.doc, plan.pages, (line) => setBusy(line), ctrl.signal);
      const missed = r.missed.length ? ` Page${r.missed.length === 1 ? "" : "s"} ${r.missed.join(", ")} could not be read.` : "";
      if (r.stopped) say(`${r.stopped}${missed}`);
      else if (missed) say(missed.trim());
      return r.stream;
    });
  };

  return (
    <section aria-labelledby="reader-sources" className={s.panel}>
      <h2 id="reader-sources">Choose a document</h2>
      <ul className={s.buttons}>
        <li>
          <button type="button" disabled={!!busy} onClick={() => onStream(sampleStream())}>
            Open the sample document
          </button>
        </li>
      </ul>
      <p className={s.hint}>The sample works offline. It has a question, an equation, a table and a graph to explore.</p>

      <h3>PDF</h3>
      <p id="reader-pdf-limits" className={s.hint}>
        At most {READER_LIMITS.pages} pages a run, from a PDF of up to {READER_LIMITS.pdfBytes / 1_000_000} megabytes. Each page is read by the AI on Unseen&apos;s server.
      </p>
      <div className={s.row}>
        <label htmlFor="reader-pdf">PDF file</label>
        <input id="reader-pdf" type="file" style={FILE} accept="application/pdf,.pdf" aria-describedby="reader-pdf-limits" disabled={!!busy} onChange={(e) => void choosePdf(e.target.files?.[0])} />
      </div>
      {pdf && (
        <div className={s.row}>
          <label htmlFor="reader-first">First page</label>
          <input id="reader-first" type="text" inputMode="numeric" value={first} onChange={(e) => setFirst(e.target.value)} />
          <label htmlFor="reader-last">Last page</label>
          <input id="reader-last" type="text" inputMode="numeric" value={last} onChange={(e) => setLast(e.target.value)} />
          <button type="button" disabled={!!busy} onClick={readPdf}>
            Read the pages
          </button>
          {busy && (
            <button type="button" onClick={() => stop.current?.abort()}>
              Stop after this page
            </button>
          )}
        </div>
      )}

      <h3>Photo of a page</h3>
      <div className={s.row}>
        <label htmlFor="reader-photo">Page photo</label>
        <input id="reader-photo" type="file" style={FILE} accept="image/png,image/jpeg,image/webp" aria-describedby="reader-photo-help" disabled={!!busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void run("Reading the photo, about 20 seconds.", () => readPhoto(file, handwritten));
        }} />
        <span id="reader-photo-help" className={s.hint}>PNG, JPEG or WebP, up to {READER_LIMITS.photoBytes / 1_000_000} megabytes.</span>
      </div>
      <div className={s.row}>
        <input id="reader-handwritten" type="checkbox" checked={handwritten} onChange={(e) => setHandwritten(e.target.checked)} />
        <label htmlFor="reader-handwritten">The page is handwritten notes (unclear parts are marked for a teacher to check)</label>
      </div>

      <h3>WhatsApp chat</h3>
      <div className={s.row}>
        <label htmlFor="reader-chat">Chat export (.txt)</label>
        <input id="reader-chat" type="file" style={FILE} accept=".txt,text/plain" aria-describedby="reader-chat-help" disabled={!!busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void run("Opening the chat.", () => readChat(file));
        }} />
        <span id="reader-chat-help" className={s.hint}>Read on this device only. Nothing is sent.</span>
      </div>
      {busy && <p role="status">{busy}</p>}
    </section>
  );
}
