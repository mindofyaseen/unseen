-- accessible tests in study classes (product review idea H, ADR-034)
--
-- A teacher builds a short timed test from curriculum practice tasks for one study class. Every
-- student gets the base time plus an extra time share (50 percent by default). A student starts the
-- test with their study class token, answers each task (the server grades it with the engine) and
-- finishes; answers after the deadline (plus a short grace) are refused by the server.
--
-- Clients get no insert or update grants on attempts or answers: the server checks the token and
-- the time, grades and writes. The class's teacher reads, closes and deletes through RLS.
-- Students' names and results leave with the student (cascade) and with the class.

-- ---------------------------------------------------------------- tests

create table public.study_tests (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references public.study_classes(id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 120),
  -- Curriculum practice ids in order; the server checks each one exists.
  practice_ids  text[] not null check (
    cardinality(practice_ids) between 1 and 20
    and array_position(practice_ids, null) is null
  ),
  minutes       smallint not null check (minutes between 1 and 180),
  extra_pct     smallint not null default 50 check (extra_pct between 0 and 200),
  -- A closed test can no longer be started; started attempts run to their deadline.
  open          boolean not null default true,
  created_at    timestamptz not null default now()
);
create index study_tests_class_idx on public.study_tests (class_id);
alter table public.study_tests enable row level security;
create policy "study_test_select_teacher" on public.study_tests for select to authenticated using (
  exists (select 1 from public.study_classes c where c.id = class_id and c.owner_id = (select auth.uid()))
);
create policy "study_test_update_teacher" on public.study_tests for update to authenticated
  using (exists (select 1 from public.study_classes c where c.id = class_id and c.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.study_classes c where c.id = class_id and c.owner_id = (select auth.uid())));
create policy "study_test_delete_teacher" on public.study_tests for delete to authenticated using (
  exists (select 1 from public.study_classes c where c.id = class_id and c.owner_id = (select auth.uid()))
);
grant select, delete on public.study_tests to authenticated;
grant update (title, open) on public.study_tests to authenticated;
-- No insert grant: the server creates tests so it can check every practice id.

-- ---------------------------------------------------------------- attempts

create table public.study_test_attempts (
  test_id      uuid not null references public.study_tests(id) on delete cascade,
  student_id   uuid not null references public.study_students(id) on delete cascade,
  started_at   timestamptz not null default now(),
  -- Fixed when the attempt starts: base time plus the extra time share.
  deadline     timestamptz not null,
  finished_at  timestamptz,
  primary key (test_id, student_id),
  check (deadline > started_at)
);
create index study_test_attempts_student_idx on public.study_test_attempts (student_id);
alter table public.study_test_attempts enable row level security;
create policy "study_attempt_select_teacher" on public.study_test_attempts for select to authenticated using (
  exists (
    select 1 from public.study_tests t join public.study_classes c on c.id = t.class_id
     where t.id = test_id and c.owner_id = (select auth.uid())
  )
);
create policy "study_attempt_delete_teacher" on public.study_test_attempts for delete to authenticated using (
  exists (
    select 1 from public.study_tests t join public.study_classes c on c.id = t.class_id
     where t.id = test_id and c.owner_id = (select auth.uid())
  )
);
grant select, delete on public.study_test_attempts to authenticated;

-- ---------------------------------------------------------------- answers

create table public.study_test_answers (
  test_id      uuid not null,
  student_id   uuid not null,
  practice_id  text not null check (practice_id ~ '^[a-z][a-z0-9-]{2,63}-p[1-9]$'),
  score        smallint not null check (score between 0 and 100),
  answered_at  timestamptz not null default now(),
  primary key (test_id, student_id, practice_id),
  foreign key (test_id, student_id) references public.study_test_attempts(test_id, student_id) on delete cascade
);
alter table public.study_test_answers enable row level security;
create policy "study_answer_select_teacher" on public.study_test_answers for select to authenticated using (
  exists (
    select 1 from public.study_tests t join public.study_classes c on c.id = t.class_id
     where t.id = test_id and c.owner_id = (select auth.uid())
  )
);
grant select on public.study_test_answers to authenticated;
-- No insert or update grant: the server grades and writes, so a score can never be forged.
