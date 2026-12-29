import { describe, expect, it } from "vitest";
import { buildPageLesson } from "@unseen/curriculum/page";
import { UNCLEAR_NOTE, blockSentences } from "@/core/v2/reader";
import { joinPages, lessonToReading, pageBlocks, streamIdFor } from "./lesson";

const reading = {
  title: "Quadratics",
  blocks: [
    { kind: "heading" as const, text: "Quadratics" },
    { kind: "text" as const, text: "Which is a root? A) 1 B) 2" },
    { kind: "equation" as const, text: "y = x^2 - 4x + 3" },
    { kind: "diagram" as const, text: "A parabola opening upward.", where: "top right" },
  ],
};

describe("page lesson to stream", () => {
  it("turns the route's lesson back into a reading without the spoken prefixes", () => {
    const back = lessonToReading(buildPageLesson(reading));
    expect(back.blocks.map((b) => b.kind)).toEqual(["heading", "text", "equation", "diagram"]);
    expect(back.blocks[3]).toEqual({ kind: "diagram", text: "A parabola opening upward.", where: "top right" });
    expect(back.blocks[2]?.text).not.toMatch(/^Equation/);
  });

  it("finds the question and the diagram, and joins pages with a heading each", () => {
    const one = pageBlocks(buildPageLesson(reading), "doc-p1", false);
    expect(one.map((b) => b.kind)).toEqual(["heading", "mcq", "math_equation", "diagram_ref"]);
    const two = pageBlocks(buildPageLesson(reading), "doc-p2", false);
    const stream = joinPages("doc", "My book", [{ page: 1, blocks: one }, { page: 2, blocks: two }]);
    expect(stream.blocks.filter((b) => b.kind === "heading" && b.text.startsWith("Page "))).toHaveLength(2);
    expect(new Set(stream.blocks.map((b) => b.id)).size).toBe(stream.blocks.length);
  });

  it("reads an unclear handwritten part as the unclear note line", () => {
    const notes = pageBlocks(buildPageLesson({ title: "Notes", blocks: [{ kind: "text", text: "x = 4" }, { kind: "text", text: "@@@ ~~~ ###" }] }), "n", true);
    const said = notes.flatMap((b) => blockSentences(b).map((s) => s.text));
    expect(said).toContain(UNCLEAR_NOTE);
  });

  it("makes a stable id from a file", () => {
    expect(streamIdFor("pdf", { name: "Chapter 3.PDF", size: 42 }, "1-4")).toBe("pdf-chapter-3-pdf-42-1-4");
  });
});
