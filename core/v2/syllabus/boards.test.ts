import { TOPICS } from "@unseen/curriculum";
import { describe, expect, it } from "vitest";
import { BOARDS, syllabusCsv, syllabusRows } from "./boards";

describe("syllabus mapping (4.1)", () => {
  it("maps every school topic for each board and never claims a chapter", () => {
    for (const b of BOARDS) {
      const rows = syllabusRows(TOPICS, b.id);
      expect(rows.length).toBe(TOPICS.filter((t) => t.level !== "university").length);
      expect(rows.every((r) => r.status === "to confirm")).toBe(true);
    }
  });
  it("marks a teacher's confirmation in the CSV", () => {
    const rows = syllabusRows(TOPICS, "punjab").slice(0, 2);
    const csv = syllabusCsv(rows, { [rows[0]!.topicId]: "Chapter 3" });
    expect(csv).toContain("confirmed by teacher,Chapter 3");
    expect(csv).toContain(",to confirm,");
  });
});
