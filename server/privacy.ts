import "server-only";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { changeClassroom } from "./classroom";
import { query } from "./db";
import { exportTestData } from "./exams";
import { exportStudyData } from "./study";

/**
 * Privacy rights for teachers (ADR-023). Students have no accounts: what a student typed is their
 * first name on homework, in live classes and in study classes (F40), and their teacher can delete it.
 * Every function takes the signed-in user's id from the session, never from a request body.
 */

export async function exportMyData(userId: string) {
  const [teacher, diagrams, assignments, submissions, classrooms, jobs, study, tests] = await Promise.all([
    query(`select display_name, school, created_at from public.teachers where user_id = $1`, [userId]),
    query(`select id, title, subject, summary, status, verification, created_at, updated_at, doc from public.diagrams where owner_id = $1 order by created_at`, [userId]),
    query(`select id, code, title, task, open, due_at, created_at from public.assignments where owner_id = $1 order by created_at`, [userId]),
    query(
      `select s.id, a.code as assignment_code, s.student_name, s.score, s.answer, s.feedback, s.duration_ms, s.created_at
         from public.submissions s join public.assignments a on a.id = s.assignment_id
        where a.owner_id = $1 order by s.created_at`,
      [userId],
    ),
    query(`select code, title, open, created_at, expires_at from public.classrooms where owner_id = $1 order by created_at`, [userId]),
    query(`select id, status, confidence, created_at from public.ai_jobs where owner_id = $1 order by created_at`, [userId]),
    exportStudyData(userId),
    exportTestData(userId),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    teacher: teacher.rows[0] ?? null,
    diagrams: diagrams.rows,
    assignments: assignments.rows,
    submissions: submissions.rows,
    classrooms: classrooms.rows,
    photoJobs: jobs.rows,
    ...study,
    ...tests,
  };
}

/**
 * Delete a student's homework submissions on one of the teacher's assignments: one submission
 * by id, or every submission under a first name (case and spacing ignored).
 */
export async function deleteSubmissions(
  userId: string,
  code: string,
  target: { id: string } | { studentName: string },
): Promise<{ ok: true; deleted: number } | { ok: false; status: 404 }> {
  const { rows } = await query<{ id: string }>(`select id from public.assignments where code = $1 and owner_id = $2`, [code, userId]);
  if (!rows[0]) return { ok: false, status: 404 };
  const res =
    "id" in target
      ? await query(`delete from public.submissions where assignment_id = $1 and id = $2`, [rows[0].id, target.id])
      : await query(
          `delete from public.submissions where assignment_id = $1 and lower(btrim(student_name)) = lower(btrim($2))`,
          [rows[0].id, target.studentName],
        );
  return { ok: true, deleted: res.rowCount ?? 0 };
}

/** End a live class (students hear it end) and delete it with every signal its students sent. */
export async function deleteClassroom(userId: string, code: string): Promise<{ ok: true; deleted: number } | { ok: false; status: 404 }> {
  // Best effort: an open class is ended first so connected students are told.
  await changeClassroom(userId, code, { end: true }).catch(() => null);
  const res = await query(`delete from public.classrooms where code = $1 and owner_id = $2`, [code, userId]);
  const deleted = res.rowCount ?? 0;
  return deleted ? { ok: true, deleted } : { ok: false, status: 404 };
}

/**
 * Delete the teacher's account and everything it owns. Photo jobs are deleted first (their foreign
 * key only sets null); the rest (profile, diagrams, homework with its submissions, classes with
 * their signals) goes by `on delete cascade` when the sign-in user is removed.
 */
export async function deleteAccount(userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const baseUrl = process.env.AMPLIFY_BACKEND_URL;
  if (!baseUrl) return { ok: false, error: "unavailable" };
  await query(`delete from public.ai_jobs where owner_id = $1`, [userId]);
  await query(`update public.classrooms set open = false where owner_id = $1`, [userId]);
  const admin = createServerAdmin({ baseUrl: `${baseUrl}/auth` });
  const { error } = await admin.deleteUser({ userId });
  if (error) {
    console.error(JSON.stringify({ msg: "account delete failed", code: (error as { code?: string }).code, status: (error as { status?: number }).status }));
    return { ok: false, error: "delete_failed" };
  }
  return { ok: true };
}
