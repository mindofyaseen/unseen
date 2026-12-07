import "server-only";
import { randomInt } from "node:crypto";
import { gradeHomework, validateTask, verifyTactileDoc, type HomeworkAction, type HomeworkAnswer } from "@unseen/engine";
import { parseTactileDoc, type Task, type TactileDoc } from "@unseen/tactile-schema";
import { query } from "./db";

/** Six characters, no 0/O or 1/I, so a code read aloud or in Braille is never ambiguous. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const isCode = (s: string) => /^[A-HJ-NP-Z2-9]{6}$/.test(s);

export type CreateResult = { ok: true; id: string; code: string } | { ok: false; status: number; error: string };

export async function createAssignment(ownerId: string, input: { title: string; doc: unknown; task: Task; dueAt?: string }): Promise<CreateResult> {
  const { rows: teacher } = await query("select 1 from public.teachers where user_id = $1", [ownerId]);
  if (teacher.length === 0) return { ok: false, status: 403, error: "teacher_profile_required" };
  const parsed = parseTactileDoc(input.doc);
  if (!parsed.ok) return { ok: false, status: 400, error: "invalid_doc" };
  const doc: TactileDoc = parsed.doc;
  if (verifyTactileDoc(doc).summary.fail > 0) return { ok: false, status: 400, error: "doc_fails_verification" };
  const problem = validateTask(doc, input.task);
  if (problem) return { ok: false, status: 400, error: problem };
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    try {
      const { rows } = await query<{ id: string }>(
        `insert into public.assignments (owner_id, code, title, doc, task, due_at) values ($1, $2, $3, $4, $5, $6) returning id`,
        [ownerId, code, input.title, JSON.stringify(doc), JSON.stringify(input.task), input.dueAt ?? null],
      );
      return { ok: true, id: rows[0]!.id, code };
    } catch (error) {
      if ((error as { code?: string }).code !== "23505") throw error; // unique violation: try another code
    }
  }
  return { ok: false, status: 503, error: "code_collision" };
}

export interface PublicAssignment {
  title: string;
  doc: TactileDoc;
  task: Task;
  open: boolean;
  dueAt: string | null;
}

/** What a student may see: never the owner, never other submissions. The task target is the answer key, so it is removed. */
export async function assignmentByCode(code: string): Promise<(PublicAssignment & { id: string; fullTask: Task }) | null> {
  const { rows } = await query<{ id: string; title: string; doc: TactileDoc; task: Task; open: boolean; due_at: Date | null }>(
    "select id, title, doc, task, open, due_at from public.assignments where code = $1",
    [code],
  );
  const r = rows[0];
  if (!r) return null;
  const { target: _target, ...visibleTask } = r.task; // eslint-disable-line @typescript-eslint/no-unused-vars
  const open = r.open && (!r.due_at || r.due_at.getTime() > Date.now());
  return { id: r.id, title: r.title, doc: r.doc, task: visibleTask as Task, fullTask: r.task, open, dueAt: r.due_at?.toISOString() ?? null };
}

export async function submitHomework(
  assignment: { id: string; doc: TactileDoc; fullTask: Task },
  input: { studentName: string; answer: HomeworkAnswer; actions: HomeworkAction[]; durationMs: number },
) {
  // The server grades again: the score the browser computed is never trusted.
  const grade = gradeHomework(assignment.doc, assignment.fullTask, input.answer);
  await query(
    `insert into public.submissions (assignment_id, student_name, answer, actions, score, feedback, duration_ms) values ($1, $2, $3, $4, $5, $6, $7)`,
    [assignment.id, input.studentName, JSON.stringify(input.answer), JSON.stringify(input.actions), grade.score, JSON.stringify(grade), Math.round(input.durationMs)],
  );
  return grade;
}
