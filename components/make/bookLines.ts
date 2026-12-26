import type { Book } from "@unseen/curriculum/book";

/** Page numbers as a short phrase: "2 to 8 and 11". */
export function pageList(pages: readonly number[]): string {
  const sorted = [...pages].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    runs.push(j > i ? `${sorted[i]} to ${sorted[j]}` : `${sorted[i]}`);
    i = j + 1;
  }
  return runs.length < 2
    ? (runs[0] ?? "")
    : `${runs.slice(0, -1).join(", ")} and ${runs.at(-1)}`;
}

/**
 * The one progress line (Design Plan, "Process"): "Pages 2 to 8 ready. Reading page 9." Processing
 * only; the listening position is shown apart.
 */
export function progressLine(book: Book): string {
  const by = (status: string) =>
    book.pages.filter((p) => p.status === status).map((p) => p.page);
  const ready = by("done");
  const reading = by("reading");
  const failed = by("failed");
  const parts = [
    ready.length
      ? `${ready.length === 1 ? "Page" : "Pages"} ${pageList(ready)} ready.`
      : "No page ready yet.",
  ];
  if (reading.length)
    parts.push(
      `Reading ${reading.length === 1 ? "page" : "pages"} ${pageList(reading)}.`,
    );
  if (failed.length)
    parts.push(
      `${failed.length === 1 ? "Page" : "Pages"} ${pageList(failed)} not read.`,
    );
  return parts.join(" ");
}

/** What a download holds: the range and any page left out (Design Plan, "Take it away"). */
export function downloadScope(book: Book): string {
  const ready = book.pages
    .filter((p) => p.status === "done")
    .map((p) => p.page);
  const missing = book.pages
    .filter((p) => p.status !== "done")
    .map((p) => p.page);
  return `${ready.length === 1 ? "Page" : "Pages"} ${pageList(ready)}${missing.length ? `; not included: ${pageList(missing)}` : ""}`;
}
