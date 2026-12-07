-- Phase 5: Live Inclusive Classroom (F10, ADR-002, WA-1).
-- Every table: grants, RLS and one policy per operation in this migration (CLAUDE.md rule).
-- The server creates classrooms and records signals through the relay connection, so the
-- browser gets no insert grants. Teachers read and manage their own rows through the Data API.

create table public.classrooms (
  id               uuid primary key default gen_random_uuid(),
  owner_id         text not null default auth.uid() references auth."user"(id) on delete cascade,
  -- Six digits, easy to read aloud or type on a Braille display. Unique among open classes.
  code             text not null check (code ~ '^[0-9]{6}$'),
  -- 128 bit random ids (32 lowercase hex). The AppSync Events onSubscribe handler only accepts this shape.
  channel          text not null unique check (channel ~ '^[0-9a-f]{32}$'),
  teacher_channel  text not null unique check (teacher_channel ~ '^[0-9a-f]{32}$'),
  title            text not null check (char_length(title) between 1 and 200),
  doc              jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 512000),
  params           jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  version          integer not null default 0,
  -- Last spoken teacher message, kept so late joiners and polling clients still hear it.
  message          text check (char_length(message) <= 200),
  open             boolean not null default true,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '4 hours'
);
create unique index classrooms_open_code_idx on public.classrooms (code) where open;
create index classrooms_owner_idx on public.classrooms (owner_id);

alter table public.classrooms enable row level security;
create policy "classroom_select_own" on public.classrooms for select to authenticated using ((select auth.uid()) = owner_id);
create policy "classroom_update_own" on public.classrooms for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "classroom_delete_own" on public.classrooms for delete to authenticated using ((select auth.uid()) = owner_id);
grant select, delete on public.classrooms to authenticated;
grant update (title, open) on public.classrooms to authenticated;
-- No insert grant: POST /api/classrooms creates the row so it can issue the code and channel ids.

create table public.classroom_signals (
  id            bigint generated always as identity primary key,
  classroom_id  uuid not null references public.classrooms(id) on delete cascade,
  student_name  text not null check (char_length(student_name) between 1 and 80),
  kind          text not null check (kind in ('joined', 'found', 'help', 'left')),
  created_at    timestamptz not null default now()
);
create index classroom_signals_room_idx on public.classroom_signals (classroom_id, id);

alter table public.classroom_signals enable row level security;
-- The classroom's teacher reads its signals. classrooms has its own owner-only policy, so the
-- subquery sees only the caller's classrooms.
create policy "signal_select_teacher" on public.classroom_signals for select to authenticated using (
  exists (select 1 from public.classrooms c where c.id = classroom_id and c.owner_id = (select auth.uid()))
);
create policy "signal_delete_teacher" on public.classroom_signals for delete to authenticated using (
  exists (select 1 from public.classrooms c where c.id = classroom_id and c.owner_id = (select auth.uid()))
);
grant select, delete on public.classroom_signals to authenticated;
-- No insert grant: students signal through POST /api/classrooms/<code>/signals.
