-- storage limits (ADR-068)
--
-- Amplify pauses the whole backend, preview and production together, when the database of one
-- environment reaches the plan's storage limit (1 GiB on the free plan). The size of a row was
-- limited and the number of rows was not, so one free account or one flood of homework could stop
-- the site for everyone.
--
-- public.within_quota() refuses a new row before that, in two steps:
--   1. The whole table has a budget. A full table takes no new rows (53100, disk_full) while every
--      other table, all reading and all studying go on. The budgets below add up to 750 MB. The file
--      of a table does not shrink when rows are deleted, it is filled again. So a table whose file has
--      reached the budget is full only while its content is over two thirds of it, and opens again by
--      itself when enough old rows are gone.
--   2. One group has a limit (one teacher, one homework, one class), so nobody can use up the budget
--      of the others (UN001, a code of our own).
-- The message is "storage_full" or "quota_reached". Both limits are far above real use: a typical
-- diagram takes 2 to 5 KB.

set local lock_timeout = '5s';

-- About how many bytes of a table are taken: its rows, and the deleted ones that vacuum has not
-- cleared yet, because nothing can be written over them before that. It measures the rows of at most
-- 200 pages, so it costs the same for a table of any size.
create function public.bytes_in_use(p_table regclass)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  pages constant numeric := greatest(pg_relation_size(p_table) / current_setting('block_size')::integer, 1);
  percent constant numeric := least(100, 100 * 200 / pages);
  columns text;
  live_rows numeric;
  live_bytes numeric;
  kept_rows numeric;
begin
  select string_agg(format('coalesce(pg_column_size(t.%I), 0)', attname), ' + ') into columns
    from pg_catalog.pg_attribute
   where attrelid = p_table and attnum > 0 and not attisdropped;
  -- 28 bytes are what each row costs on its own.
  execute format('select count(*), coalesce(sum(28 + %s), 0) from %s t tablesample system (%s)', columns, p_table, percent)
    into live_rows, live_bytes;

  -- Every row that is still in the file, deleted or not, by the counts Postgres keeps.
  select greatest(reltuples, pg_stat_get_live_tuples(p_table) + pg_stat_get_dead_tuples(p_table))
    into kept_rows
    from pg_catalog.pg_class where oid = p_table;

  if live_rows = 0 then
    -- Only deleted rows are left. Vacuum does not come for 50 or fewer, so they must not count.
    return case when kept_rows <= 50 then 0 else pg_table_size(p_table) end;
  end if;
  return live_bytes / live_rows * greatest(kept_rows, live_rows * 100 / percent);
end;
$$;
revoke all on function public.bytes_in_use(regclass) from public, anon, authenticated;

-- Arguments: the table's budget, then for a group its column, its most rows, and optionally the
-- column to measure and its most bytes.
create function public.within_quota()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  budget constant bigint := pg_size_bytes(tg_argv[0]);
  size constant bigint := pg_total_relation_size(tg_relid);
  measured constant boolean := tg_nargs = 5;
  n bigint;
  bytes bigint;
begin
  -- A browser does not see every row, so for its writes the size of the file alone decides.
  if size >= budget and (row_security_active(tg_relid) or public.bytes_in_use(tg_relid) >= budget / 3 * 2) then
    raise exception using errcode = '53100', message = 'storage_full',
      detail = format('%s has reached its budget of %s', tg_table_name, tg_argv[0]);
  end if;
  if tg_nargs = 1 then
    return new;
  end if;

  -- The other rows of the group. Stored sizes are read from the row itself, so no diagram is loaded.
  execute format(
    'select count(*), coalesce(sum(%3$s), 0) from %1$s t where t.%2$I = ($1).%2$I and t.id is distinct from ($1).id',
    tg_relid::regclass,
    tg_argv[1],
    case when measured then format('pg_column_size(t.%I)', tg_argv[3]) else '0' end
  ) into n, bytes using new;
  if n >= tg_argv[2]::bigint or (measured and bytes >= pg_size_bytes(tg_argv[4])) then
    raise exception using errcode = 'UN001', message = 'quota_reached',
      detail = format('%s: %s rows and %s for one %s', tg_table_name, n, pg_size_pretty(bytes), tg_argv[1]);
  end if;
  return new;
end;
$$;
revoke all on function public.within_quota() from public, anon, authenticated;

-- Teachers write this one from the browser. An edit may replace the diagram, so it counts too.
create trigger diagrams_quota before insert or update of doc on public.diagrams
  for each row execute function public.within_quota('200 MB', 'owner_id', '500', 'doc', '25 MB');
create trigger assignments_quota before insert on public.assignments
  for each row execute function public.within_quota('90 MB', 'owner_id', '500', 'doc', '25 MB');
create trigger submissions_quota before insert on public.submissions
  for each row execute function public.within_quota('180 MB', 'assignment_id', '2000', 'actions', '40 MB');
-- Classes leave 2 days after their end, so 100 for one teacher is 2 an hour, day and night.
create trigger classrooms_quota before insert on public.classrooms
  for each row execute function public.within_quota('80 MB', 'owner_id', '100', 'doc', '10 MB');
create trigger classroom_signals_quota before insert on public.classroom_signals
  for each row execute function public.within_quota('20 MB', 'classroom_id', '5000');
create trigger ai_jobs_quota before insert on public.ai_jobs
  for each row execute function public.within_quota('180 MB');
