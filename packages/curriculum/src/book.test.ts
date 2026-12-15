import { describe, expect, it } from "vitest";
import { BOOK_LIMITS, bookProgress, bookToHtml, bookToText, parsePageRange, runQueue, type Book } from "./book";

describe("page ranges (F30)", () => {
  it("reads ranges, single pages and all", () => {
    expect(parsePageRange("1-3, 5, 7 to 8", 10)).toEqual({ ok: true, pages: [1, 2, 3, 5, 7, 8] });
    expect(parsePageRange("3-1", 10)).toEqual({ ok: true, pages: [1, 2, 3] });
    expect(parsePageRange("", 4)).toEqual({ ok: true, pages: [1, 2, 3, 4] });
  });
  it("refuses pages outside the PDF and runs that are too long", () => {
    expect(parsePageRange("9", 5)).toEqual({ ok: false, error: "This PDF has pages 1 to 5." });
    expect(parsePageRange("all", 100).ok).toBe(false);
    expect(parsePageRange(`1-${BOOK_LIMITS.pagesPerRun + 1}`, 100).ok).toBe(false);
    expect(parsePageRange("two", 5)).toEqual({ ok: false, error: '"two" is not a page or a range. Write pages like 1-5, 8.' });
  });
});

describe("the queue (F30)", () => {
  it("runs a few at a time, retries a busy failure once and keeps going after a failure", async () => {
    let running = 0;
    let most = 0;
    const tries = new Map<number, number>();
    const res = await runQueue(
      [1, 2, 3, 4, 5],
      async (n) => {
        running++;
        most = Math.max(most, running);
        tries.set(n, (tries.get(n) ?? 0) + 1);
        await new Promise((r) => setTimeout(r, 5));
        running--;
        if (n === 2 && tries.get(n) === 1) throw new Error("busy");
        if (n === 4) throw new Error("broken");
        return n * 10;
      },
      { concurrency: 2, retry: (e) => e instanceof Error && e.message === "busy", wait: async () => {} },
    );
    expect(most).toBe(2);
    expect(res.map((r) => (r?.ok ? r.value : "x"))).toEqual([10, 20, 30, "x", 50]);
    expect(tries.get(2)).toBe(2);
    expect(tries.get(4)).toBe(1);
  });
  it("stops starting new pages when aborted", async () => {
    const stop = new AbortController();
    const res = await runQueue([1, 2, 3], async (n) => (n === 1 ? (stop.abort(), n) : n), { concurrency: 1, signal: stop.signal });
    expect(res).toEqual([{ ok: true, value: 1 }, null, null]);
  });
});

describe("book export (F30)", () => {
  const book: Book = {
    title: "Physics <chapter 3>",
    pages: [
      {
        page: 4,
        status: "done",
        lesson: {
          title: "Motion",
          steps: [
            { kind: "heading", say: "Speed" },
            { kind: "text", say: "Speed is distance over time <script>alert(1)</script>." },
            { kind: "equation", say: "v equals s over t" },
            { kind: "diagram", say: "A distance time graph.", diagram: 0 },
          ],
          diagrams: [{ description: "A distance time graph.", hint: "" }],
          practice: null,
          skippedDiagrams: 0,
        },
      },
      { page: 5, status: "failed", error: "busy" },
    ],
  };
  it("writes accessible HTML with headings, contents and escaped text", () => {
    const html = bookToHtml(book);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("<title>Physics &lt;chapter 3&gt;</title>");
    expect(html).toContain('<a href="#page-4">Page 4: Motion</a>');
    expect(html).toContain('<h2 id="page-4-h">Page 4: Motion</h2>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("Pages not read: 5.");
  });
  it("writes plain text and speaks progress", () => {
    expect(bookToText(book)).toContain("Page 4: Motion\n\nSpeed\nSpeed is distance");
    expect(bookProgress(book)).toBe("1 of 2 pages read. 1 failed. Finished.");
  });
});
