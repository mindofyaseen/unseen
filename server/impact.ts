import "server-only";
import { query } from "./db";
import { hit, type Limit } from "./guard";

/**
 * Impact Dashboard numbers (F17). Aggregates only: no names, no ids, no per person rows.
 * One database round trip, cached for 60 seconds per server instance.
 */

export const TOUCH_FORMATS = ["pdf", "svg", "stl"] as const;
export type TouchFormat = (typeof TOUCH_FORMATS)[number];

/** Global counters live in usage_counters under subject "global", one row per day. */
const counter = (bucket: string): Limit => ({ bucket, max: Number.MAX_SAFE_INTEGER, windowSec: 86_400 });
const touchBucket = (f: TouchFormat) => `touch_copy_${f}`;

export async function countTouchCopy(format: TouchFormat): Promise<void> {
  await hit("global", counter(touchBucket(format)));
}

export interface ImpactStats {
  generatedAt: string;
  challenge: { runs: number; averageScore: number | null; perfectRuns: number; medianSeconds: number | null };
  diagrams: {
    photoConverted: number;
    photoHigh: number;
    photoMedium: number;
    photoLow: number;
    published: number;
    teacherVerified: number;
    bySubject: { subject: string; count: number }[];
  };
  teaching: { teachers: number; schools: number; assignments: number; submissions: number; averageHomeworkScore: number | null; liveClasses: number; studentsJoined: number; foundIt: number; helpRequests: number };
  audio: { tourPlays: number; narratedSteps: number };
  touchCopies: Record<TouchFormat, number>;
  cost: { aiMicros: number; perPhotoMicros: number | null };
  /** Learning activity per day for the last 14 days (UTC): challenge runs, homework, live class joins and converted photos. */
  activity: { day: string; count: number }[];
}

type Row = Record<string, string | number | null>;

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

let cache: { at: number; stats: ImpactStats } | undefined;
const TTL_MS = 60_000;

const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

export async function impactStats(now = Date.now()): Promise<ImpactStats> {
  if (cache && now - cache.at < TTL_MS) return cache.stats;
  const { rows } = await query<Row & { by_subject: unknown; activity: unknown }>(`
    with
    c as (select count(*) runs, round(avg(score)::numeric, 1) avg, count(*) filter (where score >= 95) perfect,
                 round((percentile_cont(0.5) within group (order by duration_ms) / 1000)::numeric, 1) median_s
          from public.challenge_runs),
    j as (select count(*) filter (where status = 'done') done,
                 count(*) filter (where status = 'done' and confidence = 'high') high,
                 count(*) filter (where status = 'done' and confidence = 'medium') medium,
                 count(*) filter (where status = 'done' and confidence = 'low') low,
                 coalesce(sum(cost_micros), 0) cost
          from public.ai_jobs),
    d as (select count(*) filter (where status = 'published') published,
                 count(*) filter (where status = 'published' and verification = 'teacher_verified') verified
          from public.diagrams),
    s as (select coalesce(json_agg(json_build_object('subject', subject, 'count', n) order by n desc, subject), '[]') by_subject
          from (select split_part(subject, '.', 1) subject, count(*) n from public.diagrams where status = 'published' group by 1) x),
    t as (select count(*) teachers, count(distinct nullif(lower(trim(school)), '')) schools from public.teachers),
    h as (select (select count(*) from public.assignments) assignments, count(*) submissions, round(avg(score)::numeric, 1) avg
          from public.submissions),
    l as (select (select count(*) from public.classrooms) classes,
                 count(*) filter (where kind = 'joined') joined,
                 count(*) filter (where kind = 'found') found,
                 count(*) filter (where kind = 'help') help
          from public.classroom_signals),
    u as (select coalesce(sum(count) filter (where bucket = 'tour_request'), 0) tours,
                 coalesce(sum(count) filter (where subject = 'global' and bucket = 'polly_daily'), 0) narrated,
                 coalesce(sum(count) filter (where subject = 'global' and bucket = 'touch_copy_pdf'), 0) pdf,
                 coalesce(sum(count) filter (where subject = 'global' and bucket = 'touch_copy_svg'), 0) svg,
                 coalesce(sum(count) filter (where subject = 'global' and bucket = 'touch_copy_stl'), 0) stl
          from public.usage_counters
          where bucket in ('tour_request', 'polly_daily', 'touch_copy_pdf', 'touch_copy_svg', 'touch_copy_stl')),
    days as (select generate_series(date_trunc('day', now() at time zone 'utc') - interval '13 days',
                                    date_trunc('day', now() at time zone 'utc'), interval '1 day') as dt),
    events as (
      select created_at from public.challenge_runs where created_at > now() - interval '15 days'
      union all select created_at from public.submissions where created_at > now() - interval '15 days'
      union all select created_at from public.classroom_signals where kind = 'joined' and created_at > now() - interval '15 days'
      union all select created_at from public.ai_jobs where status = 'done' and created_at > now() - interval '15 days'),
    a as (select json_agg(json_build_object('day', to_char(days.dt, 'YYYY-MM-DD'), 'count', coalesce(n, 0)) order by days.dt) activity
          from days left join (select date_trunc('day', created_at at time zone 'utc') as dt, count(*) n from events group by 1) e using (dt))
    select c.runs, c.avg c_avg, c.perfect, c.median_s, j.done, j.high, j.medium, j.low, j.cost,
           d.published, d.verified, s.by_subject, t.teachers, t.schools, h.assignments, h.submissions, h.avg h_avg,
           l.classes, l.joined, l.found, l.help, u.tours, u.narrated, u.pdf, u.svg, u.stl, a.activity
    from c, j, d, s, t, h, l, u, a`);
  const r = rows[0]!;
  const done = num(r.done);
  const cost = num(r.cost);
  const stats: ImpactStats = {
    generatedAt: new Date(now).toISOString(),
    challenge: { runs: num(r.runs), averageScore: numOrNull(r.c_avg), perfectRuns: num(r.perfect), medianSeconds: numOrNull(r.median_s) },
    diagrams: {
      photoConverted: done,
      photoHigh: num(r.high),
      photoMedium: num(r.medium),
      photoLow: num(r.low),
      published: num(r.published),
      teacherVerified: num(r.verified),
      bySubject: (r.by_subject as { subject: string; count: number }[]).map((x) => ({ subject: SUBJECT_NAMES[x.subject] ?? x.subject, count: Number(x.count) })),
    },
    teaching: {
      teachers: num(r.teachers),
      schools: num(r.schools),
      assignments: num(r.assignments),
      submissions: num(r.submissions),
      averageHomeworkScore: numOrNull(r.h_avg),
      liveClasses: num(r.classes),
      studentsJoined: num(r.joined),
      foundIt: num(r.found),
      helpRequests: num(r.help),
    },
    audio: { tourPlays: num(r.tours), narratedSteps: num(r.narrated) },
    touchCopies: { pdf: num(r.pdf), svg: num(r.svg), stl: num(r.stl) },
    cost: { aiMicros: cost, perPhotoMicros: done ? Math.round(cost / done) : null },
    activity: (r.activity as { day: string; count: number }[]).map((x) => ({ day: x.day, count: Number(x.count) })),
  };
  cache = { at: now, stats };
  return stats;
}
