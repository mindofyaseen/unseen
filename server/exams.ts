import "server-only";
import { EXAM_LIMITS, examDeadline, examItems, examSummary, topicOfPractice, withinTime } from "@unseen/curriculum";
import { gradeHomework, type HomeworkAnswer } from "@unseen/engine";
import { query } from "./db";

/**
 * Accessible tests in study classes (product review idea H, ADR-034). The teacher builds a timed
 * test from curriculum practice tasks; every student gets the base time plus an extra time share.
 * The server fixes the deadline when the student starts, grades each answer with the engine and
 * refuses answers after the deadline. Scores are not told during the test, only at the end.
 */

export interface TestInput {
  title: string;
  practiceIds: string[];
  minutes: number;
  extraPct: number;
}

type Fail = { ok: false; status: number; error: string };

export async function createTest(ownerId: string, code: string, input: TestInput): Promise<{ ok: true; id: string } | Fail> {
  if (!examItems(input.practiceIds)) return { ok: false, status: 400, error: "unknown_practice" };
  const { rows } = await query<{ id: string }>(
    `insert into public.study_tests (class_id, title, practice_ids, minutes, extra_pct)
     select c.id, $3, $4, $5, $6 from public.study_classes c where c.code = $1 and c.owner_id = $2
     returning id`,
    [code, ownerId, input.title, input.practiceIds, input.minutes, input.extraPct],
  );
  return rows[0] ? { ok: true, id: rows[0].id } : { ok: false, status: 404, error: "not_found" };
}

interface TestRow {
  id: string;
  title: string;
  practice_ids: string[];
  minutes: number;
  extra_pct: number;
  open: boolean;
  created_at: Date;
}

const testView = (t: TestRow) => ({
  id: t.id,
  title: t.title,
  practiceIds: t.practice_ids,
  minutes: t.minutes,
  extraPct: t.extra_pct,
  totalMinutes: Math.round(t.minutes * (1 + t.extra_pct / 100)),
  open: t.open,
  createdAt: t.created_at.toISOString(),
});

/** The teacher's tests in one class, with how many students started and finished each. */
export async function listTests(ownerId: string, code: string) {
  const { rows } = await query<TestRow & { started: number; finished: number }>(
    `select t.id, t.title, t.practice_ids, t.minutes, t.extra_pct, t.open, t.created_at,
            count(a.student_id)::int as started, count(a.finished_at)::int as finished
       from public.study_tests t join public.study_classes c on c.id = t.class_id
       left join public.study_test_attempts a on a.test_id = t.id
      where c.code = $1 and c.owner_id = $2
      group by t.id order by t.created_at desc`,
    [code, ownerId],
  );
  return rows.map((r) => ({ ...testView(r), started: r.started, finished: r.finished }));
}

/** One test's results for its teacher: every student who started, with each task's score. */
export async function testResults(ownerId: string, code: string, testId: string) {
  const { rows } = await query<TestRow>(
    `select t.id, t.title, t.practice_ids, t.minutes, t.extra_pct, t.open, t.created_at
       from public.study_tests t join public.study_classes c on c.id = t.class_id
      where t.id = $3 and c.code = $1 and c.owner_id = $2`,
    [code, ownerId, testId],
  );
  const t = rows[0];
  if (!t) return null;
  const [attempts, answers] = await Promise.all([
    query<{ student_id: string; first_name: string; started_at: Date; deadline: Date; finished_at: Date | null }>(
      `select a.student_id, s.first_name, a.started_at, a.deadline, a.finished_at
         from public.study_test_attempts a join public.study_students s on s.id = a.student_id
        where a.test_id = $1 order by lower(s.first_name), a.started_at`,
      [t.id],
    ),
    query<{ student_id: string; practice_id: string; score: number }>(`select student_id, practice_id, score from public.study_test_answers where test_id = $1`, [t.id]),
  ]);
  const now = new Date();
  const students = attempts.rows.map((a) => {
    const scores: Record<string, number> = {};
    for (const r of answers.rows) if (r.student_id === a.student_id) scores[r.practice_id] = r.score;
    const sum = examSummary(t.practice_ids, scores);
    const done = a.finished_at !== null || !withinTime(now, a.deadline);
    return {
      studentId: a.student_id,
      firstName: a.first_name,
      startedAt: a.started_at.toISOString(),
      finishedAt: a.finished_at?.toISOString() ?? null,
      done,
      answered: sum.answered,
      score: sum.score,
      scores,
    };
  });
  const items = examItems(t.practice_ids) ?? [];
  return { ...testView(t), items, students };
}

export async function changeTest(ownerId: string, code: string, testId: string, change: { title?: string; open?: boolean }): Promise<boolean> {
  const res = await query(
    `update public.study_tests t set title = coalesce($4, t.title), open = coalesce($5, t.open)
       from public.study_classes c where t.id = $3 and c.id = t.class_id and c.code = $1 and c.owner_id = $2`,
    [code, ownerId, testId, change.title ?? null, change.open ?? null],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function deleteTest(ownerId: string, code: string, testId: string): Promise<number> {
  const res = await query(
    `delete from public.study_tests t using public.study_classes c where t.id = $3 and c.id = t.class_id and c.code = $1 and c.owner_id = $2`,
    [code, ownerId, testId],
  );
  return res.rowCount ?? 0;
}

// ---------------------------------------------------------------- the student side

interface StudentTestRow extends TestRow {
  started_at: Date | null;
  deadline: Date | null;
  finished_at: Date | null;
}

function studentView(t: StudentTestRow, now: Date) {
  const status = !t.started_at ? (t.open ? "ready" : "closed") : t.finished_at || !withinTime(now, t.deadline!) ? "done" : "in_progress";
  return {
    ...testView(t),
    status,
    deadline: t.deadline?.toISOString() ?? null,
    msLeft: status === "in_progress" ? Math.max(0, t.deadline!.getTime() - now.getTime()) : null,
  };
}

const STUDENT_TESTS = `
  select t.id, t.title, t.practice_ids, t.minutes, t.extra_pct, t.open, t.created_at,
         a.started_at, a.deadline, a.finished_at
    from public.study_tests t
    join public.study_students s on s.class_id = t.class_id and s.id = $1
    left join public.study_test_attempts a on a.test_id = t.id and a.student_id = s.id`;

/** The tests in the student's class: ready, in progress, done or closed. */
export async function myTests(studentId: string) {
  const { rows } = await query<StudentTestRow>(`${STUDENT_TESTS} order by t.created_at desc`, [studentId]);
  const now = new Date();
  return rows.map((t) => studentView(t, now));
}

async function myTest(studentId: string, testId: string): Promise<StudentTestRow | undefined> {
  const { rows } = await query<StudentTestRow>(`${STUDENT_TESTS} where t.id = $2`, [studentId, testId]);
  return rows[0];
}

/** Start (or resume) a test: the deadline is fixed now and never moves. */
export async function startTest(studentId: string, testId: string) {
  let t = await myTest(studentId, testId);
  if (!t) return { ok: false, status: 404, error: "not_found" } as const;
  if (!t.started_at) {
    if (!t.open) return { ok: false, status: 403, error: "test_closed" } as const;
    const now = new Date();
    await query(
      `insert into public.study_test_attempts (test_id, student_id, started_at, deadline) values ($1, $2, $3, $4)
       on conflict (test_id, student_id) do nothing`,
      [testId, studentId, now, examDeadline(now, t.minutes, t.extra_pct)],
    );
    t = (await myTest(studentId, testId))!;
  }
  const view = studentView(t, new Date());
  const { rows } = await query<{ practice_id: string }>(`select practice_id from public.study_test_answers where test_id = $1 and student_id = $2`, [testId, studentId]);
  const answered = new Set(rows.map((r) => r.practice_id));
  const items = (examItems(t.practice_ids) ?? []).map((i) => ({ ...i, answered: answered.has(i.practiceId) }));
  return { ok: true, test: view, items } as const;
}

/**
 * Grade and keep one answer. A task can be answered again until the deadline (the last answer
 * counts, as on paper). The score is not returned: the student hears it when they finish.
 */
export async function answerTest(studentId: string, testId: string, practiceId: string, answer: HomeworkAnswer) {
  const t = await myTest(studentId, testId);
  if (!t || !t.started_at) return { ok: false, status: 404, error: "not_started" } as const;
  if (t.finished_at) return { ok: false, status: 409, error: "finished" } as const;
  if (!withinTime(new Date(), t.deadline!)) return { ok: false, status: 409, error: "time_up" } as const;
  if (!t.practice_ids.includes(practiceId)) return { ok: false, status: 400, error: "not_in_test" } as const;
  const topic = topicOfPractice(practiceId);
  const practice = topic?.practice.find((p) => p.id === practiceId);
  if (!topic || !practice) return { ok: false, status: 400, error: "not_in_test" } as const;
  const grade = gradeHomework(topic.doc, practice.task, answer);
  await query(
    `insert into public.study_test_answers (test_id, student_id, practice_id, score) values ($1, $2, $3, $4)
     on conflict (test_id, student_id, practice_id) do update set score = excluded.score, answered_at = now()`,
    [testId, studentId, practiceId, grade.score],
  );
  const { rows } = await query<{ n: number }>(`select count(*)::int as n from public.study_test_answers where test_id = $1 and student_id = $2`, [testId, studentId]);
  const of = t.practice_ids.length;
  return { ok: true, answered: rows[0]!.n, of, say: `Answer saved. ${rows[0]!.n} of ${of} answered.` } as const;
}

/** Hand the test in (or read the result once time is up): the summary is spoken to the student. */
export async function finishTest(studentId: string, testId: string) {
  const t = await myTest(studentId, testId);
  if (!t || !t.started_at) return { ok: false, status: 404, error: "not_started" } as const;
  if (!t.finished_at) await query(`update public.study_test_attempts set finished_at = least(now(), deadline + make_interval(secs => $3)) where test_id = $1 and student_id = $2 and finished_at is null`, [testId, studentId, EXAM_LIMITS.graceSec]);
  const { rows } = await query<{ practice_id: string; score: number }>(`select practice_id, score from public.study_test_answers where test_id = $1 and student_id = $2`, [testId, studentId]);
  const scores = Object.fromEntries(rows.map((r) => [r.practice_id, r.score]));
  return { ok: true, summary: examSummary(t.practice_ids, scores), scores } as const;
}

/** For the teacher's data export (ADR-023). */
export async function exportTestData(ownerId: string) {
  const [tests, attempts, answers] = await Promise.all([
    query(
      `select t.id, c.code as class_code, t.title, t.practice_ids, t.minutes, t.extra_pct, t.open, t.created_at
         from public.study_tests t join public.study_classes c on c.id = t.class_id where c.owner_id = $1 order by t.created_at`,
      [ownerId],
    ),
    query(
      `select a.test_id, a.student_id, a.started_at, a.deadline, a.finished_at
         from public.study_test_attempts a join public.study_tests t on t.id = a.test_id
         join public.study_classes c on c.id = t.class_id where c.owner_id = $1 order by a.started_at`,
      [ownerId],
    ),
    query(
      `select r.test_id, r.student_id, r.practice_id, r.score, r.answered_at
         from public.study_test_answers r join public.study_tests t on t.id = r.test_id
         join public.study_classes c on c.id = t.class_id where c.owner_id = $1 order by r.answered_at`,
      [ownerId],
    ),
  ]);
  return { studyTests: tests.rows, studyTestAttempts: attempts.rows, studyTestAnswers: answers.rows };
}
