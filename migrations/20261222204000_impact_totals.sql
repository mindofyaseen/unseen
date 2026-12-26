-- impact totals (ADR-065)
--
-- The Impact page counted the rows that are left, and every table keeps its rows for a different
-- time (a live class 2 days, a photo result 90, a homework answer 180). Its totals mixed those
-- periods and fell back to zero as the rows went. This table counts the events themselves: one row
-- for each day and metric, with no name, code, id or address in it. There is nobody in it to forget,
-- so it is never cleaned up and every total covers the same time: since the first day.
--
-- Triggers on the work tables add to it inside the transaction of the event, so an event is counted
-- once or not at all. Events that leave no row of their own (a narration asked for, a touch copy
-- downloaded) are added by the server with public.impact_add().
--
-- Metrics, and what "total" adds up for them:
--   challenge_run        rounds of Find by sound            the scores
--   challenge_perfect    rounds with a score of 95 or more
--   homework_set         homework made by teachers
--   homework_handed_in   homework answers                   the scores
--   class_started        live classes
--   class_joined, class_found, class_help                   signals of students
--   photo_high, photo_medium, photo_low, photo_failed       the AI cost, in millionths of a US dollar
--   narration_requested, narration_made                     added by the server
--   touch_copy_pdf, touch_copy_svg, touch_copy_stl          added by the server
--
-- Server only: RLS is on with no policies and no grants for anon or authenticated.

set local lock_timeout = '5s';

create table public.impact_daily (
  -- The day in UTC.
  day     date not null,
  metric  text not null check (metric ~ '^[a-z][a-z_]{1,39}$'),
  events  bigint not null default 0 check (events >= 0),
  total   bigint not null default 0 check (total >= 0),
  primary key (day, metric)
);
alter table public.impact_daily enable row level security;

create function public.impact_add(p_metric text, p_events integer default 1, p_total bigint default 0)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.impact_daily as d (day, metric, events, total)
  values ((now() at time zone 'utc')::date, p_metric, p_events, p_total)
  on conflict (day, metric) do update
    set events = d.events + excluded.events,
        total = d.total + excluded.total;
$$;
revoke all on function public.impact_add(text, integer, bigint) from public, anon, authenticated;

-- Counts one event of the metric named in the trigger. A second argument names the column to add up.
create function public.impact_count()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  amount bigint := 0;
begin
  if tg_nargs = 2 then
    execute format('select ($1).%I::bigint', tg_argv[1]) into amount using new;
  end if;
  perform public.impact_add(tg_argv[0], 1, amount);
  return null;
end;
$$;
revoke all on function public.impact_count() from public, anon, authenticated;

-- Every trigger comes before the backfill. Creating one makes new writes to its table wait until
-- this migration commits, so an event is in the backfill or in the trigger and never in both.

create trigger impact_run after insert on public.challenge_runs
  for each row execute function public.impact_count('challenge_run', 'score');
create trigger impact_perfect after insert on public.challenge_runs
  for each row when (new.score >= 95) execute function public.impact_count('challenge_perfect');

create trigger impact_set after insert on public.assignments
  for each row execute function public.impact_count('homework_set');
create trigger impact_handed_in after insert on public.submissions
  for each row execute function public.impact_count('homework_handed_in', 'score');

create trigger impact_started after insert on public.classrooms
  for each row execute function public.impact_count('class_started');
create trigger impact_joined after insert on public.classroom_signals
  for each row when (new.kind = 'joined') execute function public.impact_count('class_joined');
create trigger impact_found after insert on public.classroom_signals
  for each row when (new.kind = 'found') execute function public.impact_count('class_found');
create trigger impact_help after insert on public.classroom_signals
  for each row when (new.kind = 'help') execute function public.impact_count('class_help');

-- A photo counts when its job ends. "done" and "failed" are both final.
create trigger impact_photo_high after update on public.ai_jobs
  for each row when (new.status = 'done' and old.status <> 'done' and new.confidence = 'high')
  execute function public.impact_count('photo_high', 'cost_micros');
create trigger impact_photo_medium after update on public.ai_jobs
  for each row when (new.status = 'done' and old.status <> 'done' and new.confidence = 'medium')
  execute function public.impact_count('photo_medium', 'cost_micros');
create trigger impact_photo_low after update on public.ai_jobs
  for each row when (new.status = 'done' and old.status <> 'done' and new.confidence = 'low')
  execute function public.impact_count('photo_low', 'cost_micros');
create trigger impact_photo_failed after update on public.ai_jobs
  for each row when (new.status = 'failed' and old.status <> 'failed')
  execute function public.impact_count('photo_failed', 'cost_micros');

-- What the rows that are still here can tell. Production has deleted nothing yet, so its totals are
-- complete from the first day.
insert into public.impact_daily (day, metric, events, total)
select (created_at at time zone 'utc')::date, 'challenge_run', count(*), sum(score)
  from public.challenge_runs group by 1
union all
select (created_at at time zone 'utc')::date, 'challenge_perfect', count(*), 0
  from public.challenge_runs where score >= 95 group by 1
union all
select (created_at at time zone 'utc')::date, 'homework_set', count(*), 0
  from public.assignments group by 1
union all
select (created_at at time zone 'utc')::date, 'homework_handed_in', count(*), sum(score)
  from public.submissions group by 1
union all
select (created_at at time zone 'utc')::date, 'class_started', count(*), 0
  from public.classrooms group by 1
union all
select (created_at at time zone 'utc')::date, 'class_' || kind, count(*), 0
  from public.classroom_signals where kind in ('joined', 'found', 'help') group by 1, 2
union all
select (updated_at at time zone 'utc')::date,
       case status when 'done' then 'photo_' || confidence else 'photo_failed' end,
       count(*), sum(cost_micros)
  from public.ai_jobs where status = 'failed' or (status = 'done' and confidence is not null) group by 1, 2
union all
select (window_start at time zone 'utc')::date,
       case bucket when 'tour_request' then 'narration_requested' when 'polly_daily' then 'narration_made' else bucket end,
       sum(count), 0
  from public.usage_counters
 where bucket in ('tour_request', 'polly_daily', 'touch_copy_pdf', 'touch_copy_svg', 'touch_copy_stl') group by 1, 2;
