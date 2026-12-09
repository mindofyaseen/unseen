import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { MASTERY_SCORE, TOPICS, stageOf, topicById, type Stage, type TopicProgress } from "@unseen/curriculum";
import { gradeHomework, type GradeResult, type HomeworkAnswer } from "@unseen/engine";
import { query } from "./db";
import { newCode } from "./homework";

/**
 * Study classes and mastery (F40, ADR-026).
 *
 * A teacher makes a lasting study class with a join code. A student joins with the code and a
 * first name and gets a random token; only its SHA-256 hash is stored. With the token, the
 * student's practice results are graded here (never trusted from the browser) and kept per task.
 * Without a token, practice is graded and nothing is stored: progress stays in the browser.
 */

export const MAX_STUDENTS_PER_CLASS = 200;

const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");
/** 32 random bytes as base64url: 43 characters. */
export const isToken = (s: string) => /^[A-Za-z0-9_-]{43}$/.test(s);

export async function createStudyClass(ownerId: string, title: string): Promise<{ ok: true; code: string } | { ok: false; status: number; error: string }> {
  const { rows: teacher } = await query("select 1 from public.teachers where user_id = $1", [ownerId]);
  if (teacher.length === 0) return { ok: false, status: 403, error: "teacher_profile_required" };
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    try {
      await query(`insert into public.study_classes (owner_id, code, title) values ($1, $2, $3)`, [ownerId, code, title]);
      return { ok: true, code };
    } catch (error) {
      if ((error as { code?: string }).code !== "23505") throw error; // unique violation: try another code
    }
  }
  return { ok: false, status: 503, error: "code_collision" };
}

export async function listStudyClasses(ownerId: string) {
  const { rows } = await query<{ code: string; title: string; open: boolean; created_at: Date; students: number }>(
    `select c.code, c.title, c.open, c.created_at, count(s.id)::int as students
       from public.study_classes c left join public.study_students s on s.class_id = c.id
      where c.owner_id = $1 group by c.id order by c.created_at desc`,
    [ownerId],
  );
  return rows.map((r) => ({ code: r.code, title: r.title, open: r.open, createdAt: r.created_at.toISOString(), students: r.students }));
}

export type JoinResult =
  | { ok: true; token: string; studentId: string; classTitle: string }
  | { ok: false; status: 404 | 409 | 403; error: "not_found" | "class_closed" | "class_full" };

export async function joinStudyClass(code: string, firstName: string): Promise<JoinResult> {
  const { rows } = await query<{ id: string; title: string; open: boolean; students: number }>(
    `select c.id, c.title, c.open, (select count(*)::int from public.study_students s where s.class_id = c.id) as students
       from public.study_classes c where c.code = $1`,
    [code],
  );
  const c = rows[0];
  if (!c) return { ok: false, status: 404, error: "not_found" };
  if (!c.open) return { ok: false, status: 403, error: "class_closed" };
  if (c.students >= MAX_STUDENTS_PER_CLASS) return { ok: false, status: 409, error: "class_full" };
  const token = randomBytes(32).toString("base64url");
  const { rows: made } = await query<{ id: string }>(
    `insert into public.study_students (class_id, first_name, token_hash) values ($1, $2, $3) returning id`,
    [c.id, firstName, hashToken(token)],
  );
  return { ok: true, token, studentId: made[0]!.id, classTitle: c.title };
}

/** The student a token belongs to, and marks them seen. Null for an unknown or malformed token. */
export async function studentByToken(token: string): Promise<{ id: string; firstName: string; classTitle: string } | null> {
  if (!isToken(token)) return null;
  const { rows } = await query<{ id: string; first_name: string; title: string }>(
    `update public.study_students s set last_seen_at = now() from public.study_classes c
      where s.token_hash = $1 and c.id = s.class_id returning s.id, s.first_name, c.title`,
    [hashToken(token)],
  );
  const r = rows[0];
  return r ? { id: r.id, firstName: r.first_name, classTitle: r.title } : null;
}

export interface PracticeOutcome {
  grade: GradeResult;
  /** The stored record after this attempt, when a student token was given. */
  saved: { best: number; bestUnaided: number; attempts: number; hints: number } | null;
}

/** Grade one practice answer with the engine and, for a class student, keep the best result. */
export async function submitPractice(input: {
  topicId: string;
  practiceId: string;
  answer: HomeworkAnswer;
  hintsUsed: number;
  studentId: string | null;
}): Promise<PracticeOutcome | null> {
  const topic = topicById(input.topicId);
  const practice = topic?.practice.find((p) => p.id === input.practiceId);
  if (!topic || !practice) return null;
  // The server grades: the browser's own score is never trusted.
  const grade = gradeHomework(topic.doc, practice.task, input.answer);
  if (!input.studentId) return { grade, saved: null };
  const unaided = input.hintsUsed === 0 ? grade.score : 0;
  const { rows } = await query<{ best_score: number; best_unaided: number; attempts: number; hints: number }>(
    `insert into public.study_mastery (student_id, topic_id, practice_id, best_score, best_unaided, attempts, hints)
     values ($1, $2, $3, $4, $5, 1, $6)
     on conflict (student_id, practice_id) do update set
       best_score   = greatest(public.study_mastery.best_score, excluded.best_score),
       best_unaided = greatest(public.study_mastery.best_unaided, excluded.best_unaided),
       attempts     = public.study_mastery.attempts + 1,
       hints        = public.study_mastery.hints + excluded.hints,
       updated_at   = now()
     returning best_score, best_unaided, attempts, hints`,
    [input.studentId, topic.id, practice.id, grade.score, unaided, input.hintsUsed],
  );
  const r = rows[0]!;
  return { grade, saved: { best: r.best_score, bestUnaided: r.best_unaided, attempts: r.attempts, hints: r.hints } };
}

interface MasteryRow {
  student_id: string;
  topic_id: string;
  practice_id: string;
  best_score: number;
  best_unaided: number;
  attempts: number;
  hints: number;
}

/** Rows to TopicProgress per topic. Studied is not stored on the server: it stays in the browser. */
function progressByTopic(rows: MasteryRow[]): Record<string, TopicProgress> {
  const out: Record<string, TopicProgress> = {};
  for (const r of rows) {
    const p = (out[r.topic_id] ??= { studied: false, practice: {} });
    p.practice[r.practice_id] = { best: r.best_score, bestUnaided: r.best_unaided, attempts: r.attempts, hints: r.hints };
  }
  return out;
}

function topicSummaries(progress: Record<string, TopicProgress>) {
  return Object.entries(progress)
    .map(([topicId, p]) => {
      const topic = topicById(topicId);
      if (!topic) return null; // a topic later removed from the curriculum
      const stage: Stage = stageOf(topic, p);
      const mastered = topic.practice.filter((t) => (p.practice[t.id]?.bestUnaided ?? 0) >= MASTERY_SCORE).length;
      return { topicId, title: topic.title, stage, mastered, of: topic.practice.length, practice: p.practice };
    })
    .filter((x) => x !== null);
}

/** A student's own results, read with their token. */
export async function myMastery(studentId: string) {
  const { rows } = await query<MasteryRow>(
    `select student_id, topic_id, practice_id, best_score, best_unaided, attempts, hints from public.study_mastery where student_id = $1`,
    [studentId],
  );
  return topicSummaries(progressByTopic(rows));
}

/** The class view for its teacher: every student, every topic they have practised, with a stage. */
export async function classMastery(ownerId: string, code: string) {
  const { rows: cls } = await query<{ id: string; title: string; open: boolean; created_at: Date }>(
    `select id, title, open, created_at from public.study_classes where code = $1 and owner_id = $2`,
    [code, ownerId],
  );
  const c = cls[0];
  if (!c) return null;
  const [students, mastery] = await Promise.all([
    query<{ id: string; first_name: string; created_at: Date; last_seen_at: Date }>(
      `select id, first_name, created_at, last_seen_at from public.study_students where class_id = $1 order by lower(first_name), created_at`,
      [c.id],
    ),
    query<MasteryRow>(
      `select m.student_id, m.topic_id, m.practice_id, m.best_score, m.best_unaided, m.attempts, m.hints
         from public.study_mastery m join public.study_students s on s.id = m.student_id where s.class_id = $1`,
      [c.id],
    ),
  ]);
  const byStudent = new Map<string, MasteryRow[]>();
  for (const r of mastery.rows) byStudent.set(r.student_id, [...(byStudent.get(r.student_id) ?? []), r]);
  const list = students.rows.map((s) => {
    const topics = topicSummaries(progressByTopic(byStudent.get(s.id) ?? []));
    return {
      id: s.id,
      firstName: s.first_name,
      joinedAt: s.created_at.toISOString(),
      lastSeenAt: s.last_seen_at.toISOString(),
      topicsMastered: topics.filter((t) => t.stage === "mastered").length,
      topics,
    };
  });
  // Per topic, how many students reached each stage: where the class needs help.
  const topicIds = [...new Set(mastery.rows.map((r) => r.topic_id))].filter((id) => topicById(id));
  const order = new Map(TOPICS.map((t, i) => [t.id, i]));
  const byTopic = topicIds
    .sort((a, b) => order.get(a)! - order.get(b)!)
    .map((id) => {
      const stages = list.map((s) => s.topics.find((t) => t.topicId === id)?.stage).filter((x) => x);
      return { topicId: id, title: topicById(id)!.title, practising: stages.filter((x) => x === "practising").length, mastered: stages.filter((x) => x === "mastered").length };
    });
  return { code, title: c.title, open: c.open, createdAt: c.created_at.toISOString(), students: list, topics: byTopic };
}

export async function changeStudyClass(ownerId: string, code: string, change: { title?: string; open?: boolean }): Promise<boolean> {
  const res = await query(
    `update public.study_classes set title = coalesce($3, title), open = coalesce($4, open) where code = $1 and owner_id = $2`,
    [code, ownerId, change.title ?? null, change.open ?? null],
  );
  return (res.rowCount ?? 0) > 0;
}

/** Delete a whole class with its students and their results (cascade). */
export async function deleteStudyClass(ownerId: string, code: string): Promise<number> {
  const res = await query(`delete from public.study_classes where code = $1 and owner_id = $2`, [code, ownerId]);
  return res.rowCount ?? 0;
}

/** A teacher removes one student from their class, with every result. */
export async function deleteStudentAsTeacher(ownerId: string, code: string, studentId: string): Promise<number> {
  const res = await query(
    `delete from public.study_students s using public.study_classes c
      where s.id = $3 and s.class_id = c.id and c.code = $1 and c.owner_id = $2`,
    [code, ownerId, studentId],
  );
  return res.rowCount ?? 0;
}

/** A student leaves their class: their name and every result are deleted. */
export async function deleteStudentSelf(studentId: string): Promise<number> {
  const res = await query(`delete from public.study_students where id = $1`, [studentId]);
  return res.rowCount ?? 0;
}

/** For the teacher's data export (ADR-023). */
export async function exportStudyData(ownerId: string) {
  const [classes, students, mastery] = await Promise.all([
    query(`select code, title, open, created_at from public.study_classes where owner_id = $1 order by created_at`, [ownerId]),
    query(
      `select s.id, c.code as class_code, s.first_name, s.created_at, s.last_seen_at
         from public.study_students s join public.study_classes c on c.id = s.class_id where c.owner_id = $1 order by s.created_at`,
      [ownerId],
    ),
    query(
      `select m.student_id, m.topic_id, m.practice_id, m.best_score, m.best_unaided, m.attempts, m.hints, m.updated_at
         from public.study_mastery m join public.study_students s on s.id = m.student_id
         join public.study_classes c on c.id = s.class_id where c.owner_id = $1 order by m.updated_at`,
      [ownerId],
    ),
  ]);
  return { studyClasses: classes.rows, studyStudents: students.rows, studyMastery: mastery.rows };
}
