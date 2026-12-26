import "server-only";
import { gradeHomework, validateTask, type GradeResult, type HomeworkAction, type HomeworkAnswer } from "@unseen/engine";
import type { Task, TactileDoc } from "@unseen/tactile-schema";
import { newLetterCode, withFreshCode } from "./codes";
import { query } from "./db";
import { ApiError, found } from "./errors";
import { checkedDoc } from "./shapes";

/** Homework (F09): a teacher sets one task on one diagram, students answer it with a code and a name. */

/** Stores a new assignment and issues its code. */
export async function createAssignment(ownerId: string, input: { title: string; doc: unknown; task: Task; dueAt?: string }): Promise<{ id: string; code: string }> {
  const doc = checkedDoc(input.doc);
  const problem = validateTask(doc, input.task);
  if (problem) throw new ApiError(400, "invalid_task", { body: { message: problem } });
  return withFreshCode(newLetterCode, async (code) => {
    const { rows } = await query<{ id: string }>(
      `insert into public.assignments (owner_id, code, title, doc, task, due_at) values ($1, $2, $3, $4, $5, $6) returning id`,
      [ownerId, code, input.title, JSON.stringify(doc), JSON.stringify(input.task), input.dueAt ?? null],
    );
    return { id: rows[0]!.id, code };
  });
}

interface Assignment {
  id: string;
  title: string;
  doc: TactileDoc;
  /** With its target, which is the answer key. */
  task: Task;
  open: boolean;
  dueAt: string | null;
}

async function assignmentByCode(code: string): Promise<Assignment> {
  const { rows } = await query<Omit<Assignment, "dueAt"> & { due_at: Date | null }>("select id, title, doc, task, open, due_at from public.assignments where code = $1", [code]);
  const { due_at: due, ...a } = found(rows[0]);
  return { ...a, open: a.open && (!due || due.getTime() > Date.now()), dueAt: due?.toISOString() ?? null };
}

/** What a student may see: never the owner, never the answer key. */
export async function readAssignment(code: string) {
  const { title, doc, task, open, dueAt } = await assignmentByCode(code);
  return { title, doc, task: { kind: task.kind, prompt: task.prompt }, open, dueAt };
}

/** Grades an answer and keeps it for the teacher. The score the browser computed is never used. */
export async function submitHomework(
  code: string,
  input: { studentName: string; answer: HomeworkAnswer; actions: HomeworkAction[]; durationMs: number },
): Promise<GradeResult> {
  const a = await assignmentByCode(code);
  if (!a.open) throw new ApiError(409, "closed");
  const grade = gradeHomework(a.doc, a.task, input.answer);
  await query(
    `insert into public.submissions (assignment_id, student_name, answer, actions, score, feedback, duration_ms) values ($1, $2, $3, $4, $5, $6, $7)`,
    [a.id, input.studentName, JSON.stringify(input.answer), JSON.stringify(input.actions), grade.score, JSON.stringify(grade), Math.round(input.durationMs)],
  );
  return grade;
}

/**
 * Deletes a student's submissions on one of the teacher's assignments: one submission by id, or every
 * submission under a first name (case and spacing ignored). Returns how many.
 */
export async function deleteSubmissions(ownerId: string, code: string, target: { id: string } | { studentName: string }): Promise<number> {
  const { rows } = await query<{ id: string }>(`select id from public.assignments where code = $1 and owner_id = $2`, [code, ownerId]);
  const { id } = found(rows[0]);
  const res =
    "id" in target
      ? await query(`delete from public.submissions where assignment_id = $1 and id = $2`, [id, target.id])
      : await query(`delete from public.submissions where assignment_id = $1 and lower(btrim(student_name)) = lower(btrim($2))`, [id, target.studentName]);
  return res.rowCount ?? 0;
}
