import { describe, expect, it } from "vitest";
import { downloadScope, pageList, progressLine } from "./bookLines";

const book = (
  pages: [number, "waiting" | "reading" | "done" | "failed"][],
) => ({ title: "B", pages: pages.map(([page, status]) => ({ page, status })) });

describe("audio book lines", () => {
  it("groups page numbers", () => {
    expect(pageList([2, 3, 4, 8, 11, 12])).toBe("2 to 4, 8 and 11 to 12");
    expect(pageList([5])).toBe("5");
  });
  it("says processing only", () => {
    expect(
      progressLine(
        book([
          [2, "done"],
          [3, "done"],
          [4, "reading"],
          [5, "failed"],
          [6, "waiting"],
        ]),
      ),
    ).toBe("Pages 2 to 3 ready. Reading page 4. Page 5 not read.");
    expect(progressLine(book([[1, "waiting"]]))).toBe("No page ready yet.");
  });
  it("names what a download leaves out", () => {
    expect(
      downloadScope(
        book([
          [1, "done"],
          [2, "failed"],
          [3, "done"],
        ]),
      ),
    ).toBe("Pages 1 and 3; not included: 2");
  });
});
