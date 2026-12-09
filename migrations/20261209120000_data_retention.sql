-- data retention (ADR-023)
--
-- public.cleanup_expired() deletes data past its retention period and returns how many rows
-- each rule removed. Server code runs it at most once a day from the health ping (F23), through
-- db-js as amplify_admin. It is an ordinary security invoker function: no anon or authenticated
-- role may execute it, and it reads no caller input.
--
-- Retention:
--   classrooms (and their signals, by cascade)  2 days after the class expired
--   submissions                                  180 days after they were handed in
--   ai_jobs that failed or never finished        7 days
--   all other ai_jobs                            90 days (the image in S3 expires after 30)
--   usage_counters windows                       30 days
-- challenge_runs are anonymous (no name, no IP) and stay for the impact dashboard.

create or replace function public.cleanup_expired()
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  n_classrooms integer;
  n_submissions integer;
  n_jobs integer;
  n_counters integer;
begin
  delete from public.classrooms where expires_at < now() - interval '2 days';
  get diagnostics n_classrooms = row_count;

  delete from public.submissions where created_at < now() - interval '180 days';
  get diagnostics n_submissions = row_count;

  delete from public.ai_jobs
   where (status <> 'done' and created_at < now() - interval '7 days')
      or created_at < now() - interval '90 days';
  get diagnostics n_jobs = row_count;

  delete from public.usage_counters where window_start < now() - interval '30 days';
  get diagnostics n_counters = row_count;

  return jsonb_build_object(
    'classrooms', n_classrooms,
    'submissions', n_submissions,
    'aiJobs', n_jobs,
    'usageCounters', n_counters
  );
end;
$$;

revoke all on function public.cleanup_expired() from public;
revoke all on function public.cleanup_expired() from anon, authenticated;
