-- retention in batches (ADR-066)
--
-- public.cleanup_expired() deleted everything past its date in one go. The work grew with the data
-- while the 30 second statement limit did not: one run that took too long would roll back whole, the
-- next day would have more to delete and retention would never succeed again.
--
-- Now it deletes in rounds of small batches and stops after 5 seconds. It always commits what it
-- did, every rule gets its turn in every round and "more" is 1 when some rows had to wait for the
-- next run. Same name, same rules and same periods as before, with two changes:
--   challenge_runs   365 days. public.impact_daily holds the totals since ADR-065.
--   ai_jobs          go with the account that made them.

set local lock_timeout = '5s';

-- The dates the rules look for that had no index.
create index classrooms_expires_idx on public.classrooms (expires_at);
create index submissions_created_idx on public.submissions (created_at);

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

    exit when largest < batch or clock_timestamp() >= stop_at;
  end loop;

  return jsonb_build_object(
    'classrooms', n_classrooms,
    'submissions', n_submissions,
    'aiJobs', n_jobs,
    'usageCounters', n_counters,
    'studyStudents', n_students,
    'challengeRuns', n_runs,
    'more', case when largest = batch then 1 else 0 end
  );
end;
$$;
revoke all on function public.cleanup_expired() from public, anon, authenticated;

-- "on delete set null" kept the results of a deleted account for up to 90 days with nobody left who
-- could ask for them.
alter table public.ai_jobs
  drop constraint ai_jobs_owner_id_fkey,
  add constraint ai_jobs_owner_id_fkey foreign key (owner_id) references auth."user"(id) on delete cascade;
