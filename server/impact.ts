import "server-only";
import { average } from "./challenge";
import { query } from "./db";
import { ApiError, describe } from "./errors";
import { logLine } from "./log";

/**
 * Impact Dashboard numbers (F17). Aggregates only: no names, no ids, no per person rows.
 *
 * What happened is read from public.impact_daily (ADR-065): one row for each day and metric, counted
 * when it happened and never deleted. What exists now is counted from its own table.
 */

export const TOUCH_FORMATS = ["pdf", "svg", "stl"] as const;
export type TouchFormat = (typeof TOUCH_FORMATS)[number];

/** Events that leave no row of their own. The database counts every other one itself. `ai_answer` adds up the cost of the tutor, the assistant and the page reader. */
export type CountedHere = "narration_requested" | "narration_made" | "ai_answer" | `touch_copy_${TouchFormat}`;

/** Adds one event to the totals. What it counts is already done for the visitor, so a lost count is only logged. */
export async function countImpact(metric: CountedHere, total = 0): Promise<void> {
  try {
    await query("select public.impact_add($1, 1, $2)", [metric, total]);
  } catch (error) {
    // Without a backend there is nothing to count into, and saying so for each request helps nobody.
    if (!(error instanceof ApiError)) console.warn(logLine({ msg: "impact count lost", metric, ...describe(error) }));
  }
}

export interface ImpactStats {
  generatedAt: string;
  /** The first day the totals cover, "YYYY-MM-DD" in UTC. Null before the first event. */
  since: string | null;
  challenge: { runs: number; averageScore: number | null; perfectRuns: number };
  diagrams: {
    photoConverted: number;
    photoHigh: number;
    photoMedium: number;
    photoLow: number;
    /** In the Library now, like the two below. */
    published: number;
    teacherVerified: number;
    bySubject: { subject: string; count: number }[];
  };
  teaching: {
    /** Accounts there are now, like `schools`. */
    teachers: number;
    schools: number;
    assignments: number;
    submissions: number;
    averageHomeworkScore: number | null;
    liveClasses: number;
    studentsJoined: number;
    foundIt: number;
    helpRequests: number;
  };
  audio: { tourPlays: number; narratedSteps: number };
  touchCopies: Record<TouchFormat, number>;
  cost: { aiMicros: number; perPhotoMicros: number | null };
  /** Learning activity per day for the last 14 days (UTC): challenge runs, homework, live class joins and converted photos. */
  activity: { day: string; count: number }[];
}

const SUBJECT_NAMES: Record<string, string> = {
  math: "Math",
  physics: "Physics",
  chemistry: "Chemistry",
  biology: "Biology",
  geometry: "Geometry",
  statistics: "Statistics",
  cs: "Computer science",
  electronics: "Electronics",
};

interface Row extends Record<string, unknown> {
  since: string | null;
  totals: Record<string, [events: number, total: number]> | null;
  activity: { day: string; count: number }[];
  subjects: { subject: string; count: number }[];
  verified: number;
  teachers: number;
  schools: number;
}

async function readStats(): Promise<ImpactStats> {
  const { rows } = await query<Row>(`
    with totals as (
      select metric, sum(events) as events, sum(total) as total from public.impact_daily group by metric),
    active as (
      select day, sum(events) as events from public.impact_daily
       where metric in ('challenge_run', 'homework_handed_in', 'class_joined', 'photo_high', 'photo_medium', 'photo_low')
       group by day),
    days as (
      select generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day')::date as day),
    subjects as (
      select split_part(subject, '.', 1) as subject, count(*) as n from public.diagrams where status = 'published' group by 1)
    select (select min(day)::text from public.impact_daily) as since,
           (select json_object_agg(metric, json_build_array(events, total)) from totals) as totals,
           (select json_agg(json_build_object('day', days.day, 'count', coalesce(active.events, 0)) order by days.day)
              from days left join active on active.day = days.day) as activity,
           (select coalesce(json_agg(json_build_object('subject', subject, 'count', n) order by n desc, subject), '[]') from subjects) as subjects,
           (select count(*)::int from public.diagrams where status = 'published' and verification = 'teacher_verified') as verified,
           (select count(*)::int from public.teachers) as teachers,
           (select count(distinct nullif(lower(btrim(school)), ''))::int from public.teachers) as schools`);
  const r = rows[0]!;
  const events = (metric: string) => r.totals?.[metric]?.[0] ?? 0;
  const total = (metric: string) => r.totals?.[metric]?.[1] ?? 0;
  const mean = (metric: string) => (events(metric) ? average(total(metric), events(metric)) : null);
  const converted = events("photo_high") + events("photo_medium") + events("photo_low");
  const photoCost = total("photo_high") + total("photo_medium") + total("photo_low") + total("photo_failed");
  return {
    generatedAt: new Date().toISOString(),
    since: r.since,
    challenge: { runs: events("challenge_run"), averageScore: mean("challenge_run"), perfectRuns: events("challenge_perfect") },
    diagrams: {
      photoConverted: converted,
      photoHigh: events("photo_high"),
      photoMedium: events("photo_medium"),
      photoLow: events("photo_low"),
      published: r.subjects.reduce((sum, s) => sum + s.count, 0),
      teacherVerified: r.verified,
      bySubject: r.subjects.map((s) => ({ subject: SUBJECT_NAMES[s.subject] ?? s.subject, count: s.count })),
    },
    teaching: {
      teachers: r.teachers,
      schools: r.schools,
      assignments: events("homework_set"),
      submissions: events("homework_handed_in"),
      averageHomeworkScore: mean("homework_handed_in"),
      liveClasses: events("class_started"),
      studentsJoined: events("class_joined"),
      foundIt: events("class_found"),
      helpRequests: events("class_help"),
    },
    audio: { tourPlays: events("narration_requested"), narratedSteps: events("narration_made") },
    touchCopies: { pdf: events("touch_copy_pdf"), svg: events("touch_copy_svg"), stl: events("touch_copy_stl") },
    cost: { aiMicros: photoCost + total("ai_answer"), perPhotoMicros: converted ? Math.round(photoCost / converted) : null },
    activity: r.activity,
  };
}

const KEEP_MS = 60_000;
let kept: { stats: Promise<ImpactStats>; until: number } | undefined;

/** One database round trip a minute per server instance. Visitors who come together share it, and a failure is not kept. */
export function impactStats(): Promise<ImpactStats> {
  if (kept && kept.until > Date.now()) return kept.stats;
  const entry = { stats: readStats(), until: Date.now() + KEEP_MS };
  kept = entry;
  entry.stats.catch(() => void (kept === entry && (kept = undefined)));
  return entry.stats;
}
