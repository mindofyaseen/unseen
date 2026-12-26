import "server-only";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { endClasses } from "./classroom";
import { query } from "./db";
import { ApiError } from "./errors";
import { exportTestData } from "./exams";
import { deleteImages } from "./media";
import { exportStudyData } from "./study";

/**
 * Privacy rights for teachers (ADR-023). Students have no accounts: what a student typed is their
 * first name on homework, in live classes and in study classes (F40), and their teacher can delete it.
 * Every function takes the signed-in user's id from the session, never from a request body.
 */

/** Everything the account holds, with everything its students sent. */
export async function exportMyData(userId: string) {
  const [teacher, diagrams, assignments, submissions, classrooms, signals, jobs, study, tests] = await Promise.all([
    query(`select display_name, school, created_at from public.teachers where user_id = $1`, [userId]),
    query(`select id, title, subject, summary, status, verification, created_at, updated_at, doc from public.diagrams where owner_id = $1 order by created_at`, [userId]),
    query(`select id, code, title, doc, task, open, due_at, created_at from public.assignments where owner_id = $1 order by created_at`, [userId]),
    query(
      `select s.id, a.code as assignment_code, s.student_name, s.score, s.answer, s.actions, s.feedback, s.duration_ms, s.created_at
         from public.submissions s join public.assignments a on a.id = s.assignment_id
        where a.owner_id = $1 order by s.created_at`,
      [userId],
    ),
    query(`select id, code, title, doc, params, message, open, created_at, expires_at from public.classrooms where owner_id = $1 order by created_at`, [userId]),
    query(
      `select s.classroom_id, s.student_name, s.kind, s.created_at
         from public.classroom_signals s join public.classrooms c on c.id = s.classroom_id where c.owner_id = $1 order by s.id`,
      [userId],
    ),
    query(`select id, status, hint, doc, report, confidence, created_at from public.ai_jobs where owner_id = $1 order by created_at`, [userId]),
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
    classroomSignals: signals.rows,
    photoJobs: jobs.rows,
    ...study,
    ...tests,
  };
}

/**
 * Deletes the teacher's account and everything it owns. Students in a live class hear it end. The photos
 * go from S3 and the limit counters, which name the account, go from their table. Everything else goes
 * by `on delete cascade` with the sign-in user, so a failure before that leaves the account whole.
 */
export async function deleteAccount(userId: string): Promise<void> {
  await endClasses(userId);
  const { rows: photos } = await query<{ image_key: string }>(`delete from public.ai_jobs where owner_id = $1 returning image_key`, [userId]);
  await Promise.all([deleteImages(photos.map((p) => p.image_key)), query(`delete from public.usage_counters where subject = $1`, [`user:${userId}`])]);
  const admin = createServerAdmin({
    baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth`,
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }),
  });
  const { error } = await admin.deleteUser({ userId });
  if (error) throw new ApiError(503, "delete_failed", { cause: error });
}
