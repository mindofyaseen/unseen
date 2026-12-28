-- feedback
--
-- What a student or teacher tells us from the Help page: the page it is about, a rating from 1 to 5,
-- an optional comment and whether they use a screen reader. No name, account, address or session is
-- stored, and the server takes out what looks like an email address or a phone number before it is
-- written. Read only by the maintainers with `aws amplifygen3 db query`.
--
-- Server only: RLS is on with no policies and no grants for anon or authenticated. Kept 180 days by
-- public.cleanup_expired(), which is otherwise the same as in ADR-066.

set local lock_timeout = '5s';

create table public.feedback (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  page          text not null check (page ~ '^/[A-Za-z0-9/_-]{0,79}$'),
  rating        smallint not null check (rating between 1 and 5),
  comment       text not null default '' check (char_length(comment) <= 1000),
  screen_reader boolean
);
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
create index feedback_created_idx on public.feedback (created_at);

create or replace function public.cleanup_expired()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  batch constant integer := 500;
  stop_at constant timestamptz := clock_timestamp() + interval '5 seconds';
  deleted integer;
  -- The largest batch of the round. A full one means there may be more.
  largest integer;
  n_classrooms integer := 0;
  n_submissions integer := 0;
  n_jobs integer := 0;
  n_counters integer := 0;
  n_students integer := 0;
  n_runs integer := 0;
  n_feedback integer := 0;
begin
  loop
    -- A live class and its signals (by cascade), counted from its end.
    delete from public.classrooms where id in (
      select id from public.classrooms where expires_at < now() - interval '2 days' limit batch
    );
    get diagnostics deleted = row_count;
    n_classrooms := n_classrooms + deleted;
    largest := deleted;

    delete from public.submissions where id in (
      select id from public.submissions where created_at < now() - interval '180 days' limit batch
    );
    get diagnostics deleted = row_count;
    n_submissions := n_submissions + deleted;
    largest := greatest(largest, deleted);

    -- The picture itself leaves S3 after 30 days (infra/environment.yaml).
    delete from public.ai_jobs where id in (
      select id from public.ai_jobs
       where (status <> 'done' and created_at < now() - interval '7 days')
          or created_at < now() - interval '90 days'
       limit batch
    );
    get diagnostics deleted = row_count;
    n_jobs := n_jobs + deleted;
    largest := greatest(largest, deleted);

    delete from public.usage_counters where ctid = any (array(
      select ctid from public.usage_counters where window_start < now() - interval '30 days' limit batch
    ));
    get diagnostics deleted = row_count;
    n_counters := n_counters + deleted;
    largest := greatest(largest, deleted);

    -- A student in a study class and their results (by cascade), counted from the last visit.
    delete from public.study_students where id in (
      select id from public.study_students where last_seen_at < now() - interval '365 days' limit batch
    );
    get diagnostics deleted = row_count;
    n_students := n_students + deleted;
    largest := greatest(largest, deleted);

    delete from public.challenge_runs where id in (
      select id from public.challenge_runs where created_at < now() - interval '365 days' limit batch
    );
    get diagnostics deleted = row_count;
    n_runs := n_runs + deleted;
    largest := greatest(largest, deleted);

    delete from public.feedback where id in (
      select id from public.feedback where created_at < now() - interval '180 days' limit batch
    );
    get diagnostics deleted = row_count;
    n_feedback := n_feedback + deleted;
    largest := greatest(largest, deleted);

    exit when largest < batch or clock_timestamp() >= stop_at;
  end loop;

  return jsonb_build_object(
    'classrooms', n_classrooms,
    'submissions', n_submissions,
    'aiJobs', n_jobs,
    'usageCounters', n_counters,
    'studyStudents', n_students,
    'challengeRuns', n_runs,
    'feedback', n_feedback,
    'more', case when largest = batch then 1 else 0 end
  );
end;
$$;
revoke all on function public.cleanup_expired() from public, anon, authenticated;
