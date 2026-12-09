-- study classes and mastery (F40, ADR-026)
--
-- Progress lives in the student's browser by default. A student who joins a teacher's study class
-- (a lasting class with a join code, unlike a live classroom that ends after two days) also sends
-- their graded practice results here, under an anonymous id and the first name they typed.
--
-- Students have no accounts. Joining returns a random token that only the student's browser keeps;
-- this table stores its SHA-256 hash, never the token. Clients get no insert or update grants: the
-- server checks the token, grades the answer with the engine and writes the result itself.
-- The class's teacher reads and deletes through RLS. Every table: grants, RLS and policies here.

-- ---------------------------------------------------------------- study classes

create table public.study_classes (
  id          uuid primary key default gen_random_uuid(),
  owner_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  -- Students type this code. Created by the server route, never chosen by the client.
  code        text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  title       text not null check (char_length(title) between 1 and 120),
  -- A closed class takes no new students; joined students keep sending results.
  open        boolean not null default true,
  created_at  timestamptz not null default now()
);
create index study_classes_owner_idx on public.study_classes (owner_id);
alter table public.study_classes enable row level security;
create policy "study_class_select_own" on public.study_classes for select to authenticated using ((select auth.uid()) = owner_id);
create policy "study_class_update_own" on public.study_classes for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "study_class_delete_own" on public.study_classes for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, delete on public.study_classes to authenticated;
grant update (title, open) on public.study_classes to authenticated;
-- No insert grant: the server creates classes so it can check the teacher profile and issue the code.

-- ---------------------------------------------------------------- students

create table public.study_students (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references public.study_classes(id) on delete cascade,
  first_name    text not null check (char_length(first_name) between 1 and 40),
  -- base64url SHA-256 of the token the student's browser holds.
  token_hash    text not null unique check (token_hash ~ '^[A-Za-z0-9_-]{43}$'),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index study_students_class_idx on public.study_students (class_id);
alter table public.study_students enable row level security;
-- study_classes has its own owner-only policy, so this subquery sees only the caller's classes.
create policy "study_student_select_teacher" on public.study_students for select to authenticated using (
  exists (select 1 from public.study_classes c where c.id = class_id and c.owner_id = (select auth.uid()))
);
create policy "study_student_delete_teacher" on public.study_students for delete to authenticated using (
  exists (select 1 from public.study_classes c where c.id = class_id and c.owner_id = (select auth.uid()))
);
-- Column grant: the teacher never reads token_hash.
grant select (id, class_id, first_name, created_at, last_seen_at) on public.study_students to authenticated;
grant delete on public.study_students to authenticated;

-- ---------------------------------------------------------------- mastery

create table public.study_mastery (
  student_id    uuid not null references public.study_students(id) on delete cascade,
  topic_id      text not null check (topic_id ~ '^[a-z][a-z0-9-]{2,63}$'),
  practice_id   text not null check (practice_id ~ '^[a-z][a-z0-9-]{2,63}-p[1-9]$'),
  best_score    smallint not null check (best_score between 0 and 100),
  best_unaided  smallint not null check (best_unaided between 0 and 100),
  attempts      integer not null check (attempts >= 1),
  hints         integer not null check (hints >= 0),
  updated_at    timestamptz not null default now(),
  primary key (student_id, practice_id)
);
alter table public.study_mastery enable row level security;
create policy "study_mastery_select_teacher" on public.study_mastery for select to authenticated using (
  exists (
    select 1 from public.study_students s join public.study_classes c on c.id = s.class_id
     where s.id = student_id and c.owner_id = (select auth.uid())
  )
);
create policy "study_mastery_delete_teacher" on public.study_mastery for delete to authenticated using (
  exists (
    select 1 from public.study_students s join public.study_classes c on c.id = s.class_id
     where s.id = student_id and c.owner_id = (select auth.uid())
  )
);
grant select, delete on public.study_mastery to authenticated;
-- No insert or update grant: the server grades and writes, so a score can never be forged.

-- ---------------------------------------------------------------- retention (ADR-023, ADR-026)
--
-- Adds one rule to public.cleanup_expired(): a study class student not seen for 365 days is
-- deleted with their results (by cascade). Every earlier rule is unchanged.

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
  n_students integer;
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

  delete from public.study_students where last_seen_at < now() - interval '365 days';
  get diagnostics n_students = row_count;

  return jsonb_build_object(
    'classrooms', n_classrooms,
    'submissions', n_submissions,
    'aiJobs', n_jobs,
    'usageCounters', n_counters,
    'studyStudents', n_students
  );
end;
$$;

revoke all on function public.cleanup_expired() from public;
revoke all on function public.cleanup_expired() from anon, authenticated;
