-- teachers library homework
--
-- Phase 4: teacher profiles, the Open Tactile Library and Solve and Draw Back homework.
-- Every table: grants, RLS and one policy per operation in this migration (CLAUDE.md rule).
-- Students are guests: they never touch these tables through the Data API. They open an
-- assignment by its code and submit through server routes, which grade before inserting.

-- ---------------------------------------------------------------- teachers

create table public.teachers (
  user_id      text primary key default auth.uid() references auth."user"(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  school       text check (char_length(school) <= 120),
  created_at   timestamptz not null default now()
);
alter table public.teachers enable row level security;
create policy "teacher_select_own" on public.teachers for select to authenticated using ((select auth.uid()) = user_id);
create policy "teacher_insert_own" on public.teachers for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "teacher_update_own" on public.teachers for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select on public.teachers to authenticated;
grant insert (display_name, school), update (display_name, school) on public.teachers to authenticated;

-- ---------------------------------------------------------------- library

create table public.diagrams (
  id            uuid primary key default gen_random_uuid(),
  owner_id      text not null default auth.uid() references auth."user"(id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 200),
  subject       text not null check (subject ~ '^[a-z]+(\.[a-z_]+)*$' and char_length(subject) <= 80),
  summary       text check (char_length(summary) <= 500),
  doc           jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 512000),
  status        text not null default 'draft' check (status in ('draft', 'published')),
  verification  text not null default 'draft' check (verification in ('draft', 'ai_verified', 'teacher_verified')),
  source_job    uuid,
  search        tsvector generated always as (
                  to_tsvector('english', coalesce(title, '') || ' ' || replace(subject, '.', ' ') || ' ' || coalesce(summary, ''))
                ) stored,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Only a teacher-verified diagram can be published: students rely on it.
  constraint published_needs_teacher check (status <> 'published' or verification = 'teacher_verified')
);
create index diagrams_owner_idx on public.diagrams (owner_id);
create index diagrams_published_idx on public.diagrams (created_at desc) where status = 'published';
create index diagrams_search_idx on public.diagrams using gin (search);
alter table public.diagrams enable row level security;
create policy "diagram_read_published_or_own" on public.diagrams for select to anon, authenticated
  using (status = 'published' or owner_id = (select auth.uid()));
-- Writing to the library needs a teacher profile; teachers.select is owner-only, so this checks the caller.
create policy "diagram_insert_teacher" on public.diagrams for insert to authenticated with check (
  (select auth.uid()) = owner_id and exists (select 1 from public.teachers t where t.user_id = (select auth.uid()))
);
create policy "diagram_update_teacher" on public.diagrams for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id and exists (select 1 from public.teachers t where t.user_id = (select auth.uid())));
create policy "diagram_delete_own" on public.diagrams for delete to authenticated using ((select auth.uid()) = owner_id);
grant select on public.diagrams to anon, authenticated;
grant insert (title, subject, summary, doc, status, verification, source_job),
      update (title, subject, summary, doc, status, verification, updated_at)
  on public.diagrams to authenticated;
grant delete on public.diagrams to authenticated;

-- ---------------------------------------------------------------- homework

create table public.assignments (
  id          uuid primary key default gen_random_uuid(),
  owner_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  -- Students type this code. Created by the server route, never chosen by the client.
  code        text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  title       text not null check (char_length(title) between 1 and 200),
  doc         jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 512000),
  task        jsonb not null check (jsonb_typeof(task) = 'object'),
  open        boolean not null default true,
  due_at      timestamptz,
  created_at  timestamptz not null default now()
);
create index assignments_owner_idx on public.assignments (owner_id);
alter table public.assignments enable row level security;
create policy "assignment_select_own" on public.assignments for select to authenticated using ((select auth.uid()) = owner_id);
create policy "assignment_update_own" on public.assignments for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "assignment_delete_own" on public.assignments for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, delete on public.assignments to authenticated;
grant update (title, open, due_at) on public.assignments to authenticated;
-- No insert grant: the server creates assignments so it can validate the task and issue the code.

create table public.submissions (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references public.assignments(id) on delete cascade,
  student_name   text not null check (char_length(student_name) between 1 and 80),
  answer         jsonb not null check (jsonb_typeof(answer) = 'object' and pg_column_size(answer) < 256000),
  actions        jsonb not null check (jsonb_typeof(actions) = 'array' and pg_column_size(actions) < 512000),
  score          smallint not null check (score between 0 and 100),
  feedback       jsonb not null check (jsonb_typeof(feedback) = 'object'),
  duration_ms    integer not null check (duration_ms between 0 and 86400000),
  created_at     timestamptz not null default now()
);
create index submissions_assignment_idx on public.submissions (assignment_id, created_at desc);
alter table public.submissions enable row level security;
-- The assignment's teacher reads its submissions. assignments has its own owner-only policy,
-- so this subquery sees only the caller's assignments (no recursion: different table).
create policy "submission_select_teacher" on public.submissions for select to authenticated using (
  exists (select 1 from public.assignments a where a.id = assignment_id and a.owner_id = (select auth.uid()))
);
create policy "submission_delete_teacher" on public.submissions for delete to authenticated using (
  exists (select 1 from public.assignments a where a.id = assignment_id and a.owner_id = (select auth.uid()))
);
grant select, delete on public.submissions to authenticated;
-- No insert grant: the server grades and inserts, so a score can never be forged.
