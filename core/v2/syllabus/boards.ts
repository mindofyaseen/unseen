import type { Topic } from "@unseen/curriculum";

/**
 * Syllabus mapping (Unseen 2.0, item 4.1) for the three boards most Pakistani blind schools follow.
 * We map each topic to the board, the class and the subject it is taught in. Chapter and unit names
 * are NOT given: they differ by edition and we have not checked them against the official books, so
 * every row says "to confirm" until a teacher confirms it. A teacher's confirmation is kept on the
 * device only (see `confirmKey`).
 */
export const BOARDS = [
  { id: "punjab", name: "Punjab", body: "Punjab Curriculum and Textbook Board (PCTB)" },
  { id: "federal", name: "Federal", body: "Federal Board of Intermediate and Secondary Education (FBISE)" },
  { id: "sindh", name: "Sindh", body: "Sindh Textbook Board (STBB)" },
] as const;

export type BoardId = (typeof BOARDS)[number]["id"];

const SUBJECT_NAME: Record<string, string> = { math: "Mathematics", physics: "Physics", chemistry: "Chemistry", biology: "Biology", statistics: "Statistics", cs: "Computer Science", geography: "Geography" };
const CLASS: Record<string, string> = { "grade-9-10": "Class 9 and 10 (Matric)", "grade-11-12": "Class 11 and 12 (Intermediate)" };

export interface SyllabusRow {
  board: BoardId;
  topicId: string;
  topic: string;
  classes: string;
  subject: string;
  status: "to confirm";
}

/** Rows for every school topic. University topics are outside the boards and are left out. */
export function syllabusRows(topics: readonly Topic[], board: BoardId): SyllabusRow[] {
  return topics
    .filter((t) => CLASS[t.level])
    .map((t) => ({ board, topicId: t.id, topic: t.title, classes: CLASS[t.level]!, subject: SUBJECT_NAME[t.subject] ?? t.subject, status: "to confirm" as const }));
}

/** Where a teacher's "confirmed, chapter N" note is kept in this browser. */
export const confirmKey = (board: BoardId, topicId: string) => `unseen.v2.syllabus.${board}.${topicId}`;

export function syllabusCsv(rows: readonly SyllabusRow[], notes: Readonly<Record<string, string>> = {}): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return ["board,topic_id,topic,classes,subject,status,teacher_note", ...rows.map((r) => [r.board, r.topicId, r.topic, r.classes, r.subject, notes[r.topicId] ? "confirmed by teacher" : r.status, notes[r.topicId] ?? ""].map(cell).join(","))].join("\r\n") + "\r\n";
}
