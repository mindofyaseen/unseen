-- library and class access (ADR-067)
--
-- The library: the database owns "last changed", because the Library and the daily narration are
-- ordered by it and a browser could write any date. Visitors read a list of named columns, so a
-- column added later is private until someone decides otherwise.
-- Live classes: server only. Teachers could change and delete them through the Data API, which no
-- page does and which would end a class without telling its students.
-- Indexes: one for each order the app asks for, in place of the ones that still needed a sort.

set local lock_timeout = '5s';

-- ---------------------------------------------------------------- library

create function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.set_updated_at() from public, anon, authenticated;

-- The update grant on updated_at stays: pages that still send the column keep working, and the
-- trigger decides the value.
create trigger diagrams_updated_at before update on public.diagrams
  for each row execute function public.set_updated_at();

-- Never read, never written and empty in every environment.
alter table public.diagrams drop column source_job;

-- Everything but the owner. Signed-in teachers keep the whole row: their library filters by owner.
revoke select on public.diagrams from anon;
grant select (id, title, subject, summary, doc, status, verification, search, created_at, updated_at)
  on public.diagrams to anon;
-- One policy for each role. A visitor owns nothing, so nothing is asked about owners, and the index
-- of published diagrams fits every read.
alter policy "diagram_read_published_or_own" on public.diagrams to authenticated;
create policy "diagram_read_published" on public.diagrams for select to anon using (status = 'published');

-- The public Library and the narration made ahead of time: published, last changed first.
create index diagrams_recent_idx on public.diagrams (updated_at desc) where status = 'published';
drop index public.diagrams_published_idx;
-- A teacher's own library.
create index diagrams_owner_recent_idx on public.diagrams (owner_id, created_at desc);
drop index public.diagrams_owner_idx;

-- ---------------------------------------------------------------- homework and challenge

create index assignments_owner_recent_idx on public.assignments (owner_id, created_at desc);
drop index public.assignments_owner_idx;

-- Nothing asks for the rounds of one diagram.
drop index public.challenge_runs_diagram_idx;

-- ---------------------------------------------------------------- live classes

drop policy "classroom_select_own" on public.classrooms;
drop policy "classroom_update_own" on public.classrooms;
drop policy "classroom_delete_own" on public.classrooms;
revoke all on public.classrooms from anon, authenticated;

drop policy "signal_select_teacher" on public.classroom_signals;
drop policy "signal_delete_teacher" on public.classroom_signals;
revoke all on public.classroom_signals from anon, authenticated;

-- Every change of a live class first finds the teacher's newest class with its code.
create index classrooms_owner_code_idx on public.classrooms (owner_id, code, created_at desc);
drop index public.classrooms_owner_idx;
