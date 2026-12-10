import { describe, expect, it } from "vitest";
import { PageReading, buildPageLesson, diagramHint } from "./index";

const reading = PageReading.parse({
  title: "Quadratic functions",
  subject: "math",
  blocks: [
    { kind: "heading", text: "Quadratic functions" },
    { kind: "text", text: "A quadratic function makes a U shaped curve called a parabola." },
    { kind: "equation", text: "y = x^2 - 4" },
    { kind: "diagram", text: "a parabola crossing the x axis at minus 2 and 2", where: "bottom left" },
    { kind: "diagram", text: "a table of values", where: "bottom right" },
    { kind: "diagram", text: "a second graph" },
    { kind: "diagram", text: "a third graph" },
    { kind: "diagram", text: "a fourth graph" },
  ],
});

describe("page to lesson", () => {
  it("keeps reading order and speaks equations in words", () => {
    const lesson = buildPageLesson(reading);
    expect(lesson.steps.map((s) => s.kind)).toEqual(["heading", "text", "equation", "diagram", "diagram", "diagram", "diagram", "text"]);
    expect(lesson.steps[2]!.say).toBe("Equation: y equals x squared minus 4");
    expect(lesson.steps[1]!.say).toBe("A quadratic function makes a U shaped curve called a parabola.");
    const inline = buildPageLesson(PageReading.parse({ title: "t", blocks: [{ kind: "text", text: "It has the form y = ax^2 + c." }] }));
    expect(inline.steps[0]!.say).toBe("It has the form y equals ax squared plus c.");
    expect(lesson.steps[3]).toMatchObject({ kind: "diagram", diagram: 0, say: "Diagram 1: a parabola crossing the x axis at minus 2 and 2" });
  });

  it("caps diagrams and describes the rest in words", () => {
    const lesson = buildPageLesson(reading);
    expect(lesson.diagrams).toHaveLength(4);
    expect(lesson.skippedDiagrams).toBe(1);
    expect(lesson.steps[7]!.say).toBe("A diagram: a fourth graph");
    expect(lesson.diagrams[0]!.hint).toContain("It is bottom left on the page.");
  });

  it("ends with a curriculum question, never a made up one", () => {
    const lesson = buildPageLesson(reading);
    expect(lesson.practice?.topicId).toMatch(/quadratic|parabola/);
    expect(lesson.practice?.question.length).toBeGreaterThan(10);
    const none = buildPageLesson(PageReading.parse({ title: "Medieval poetry", blocks: [{ kind: "text", text: "A sonnet." }] }));
    expect(none.practice).toBeNull();
  });

  it("refuses a bad reading and keeps hints short", () => {
    expect(PageReading.safeParse({ title: "", blocks: [] }).success).toBe(false);
    expect(PageReading.safeParse({ title: "x", blocks: [{ kind: "video", text: "y" }] }).success).toBe(false);
    expect(diagramHint("d".repeat(900), "w".repeat(80)).length).toBeLessThanOrEqual(500);
  });
});
