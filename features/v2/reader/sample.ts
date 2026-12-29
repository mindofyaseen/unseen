import { parabola } from "@unseen/tactile-schema/fixtures";
import { assertDocumentStream, type DocumentStream } from "@/core/v2/reader";

/** The id of the built in sample, so its resume point is kept apart from real documents. */
export const SAMPLE_ID = "sample-quadratics";

/**
 * A built in document for trying the reader with no file and no network: a heading, prose, an
 * equation, a multiple choice question, a table, an explorable diagram (the parabola fixture), a
 * handwritten note that needs a teacher's check and a diagram that can only be described.
 */
export function sampleStream(): DocumentStream {
  return assertDocumentStream({
    id: SAMPLE_ID,
    title: "Sample: quadratic functions",
    blocks: [
      { kind: "heading", id: "s-title", text: "Sample: quadratic functions", level: 1 },
      {
        kind: "prose",
        id: "s-intro",
        text: "A quadratic function makes a U shaped curve called a parabola. Its lowest or highest point is called the vertex.",
      },
      { kind: "math_equation", id: "s-eq", source: "y = x^2 - 4x + 3" },
      {
        kind: "mcq",
        id: "s-mcq",
        stem: "Which value of x is a root of this function?",
        options: [
          { key: "A", text: "1" },
          { key: "B", text: "2" },
          { key: "C", text: "4" },
        ],
        answerKey: "A",
      },
      {
        kind: "table",
        id: "s-table",
        caption: "Values of y",
        header: ["x", "y"],
        rows: [
          ["0", "3"],
          ["1", "0"],
          ["2", "-1"],
          ["3", "0"],
        ],
      },
      {
        kind: "diagram_ref",
        id: "s-graph",
        diagramId: "sample-parabola",
        description: "The graph of y = x^2 - 4x + 3, a parabola that opens upward.",
        where: "below the table",
        doc: parabola,
      },
      {
        kind: "handwritten_note",
        id: "s-note",
        text: "Teacher note: ?# 3",
        confidence: 0.3,
        needsReview: true,
        segments: [{ text: "Teacher note: ?# 3", confidence: 0.3, needsReview: true }],
      },
      {
        kind: "diagram_ref",
        id: "s-sketch",
        diagramId: "sample-sketch",
        description: "A hand drawn sketch of a ball thrown in an arc.",
      },
      { kind: "prose", id: "s-end", text: "That is the end of the sample." },
    ],
  });
}
