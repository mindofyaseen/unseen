-- ai jobs
--
-- One row per Photo to Tactile request. Written only by server code (db-js as amplify_admin).
-- RLS on, no grants or policies for anon or authenticated: the Data API cannot see it.
-- The job id is an unguessable UUID that acts as a capability for guests.

create table public.ai_jobs (
  id              uuid primary key default gen_random_uuid(),
  owner_id        text references auth."user"(id) on delete set null,
  requester       text not null check (char_length(requester) between 1 and 128),
  image_key       text not null check (char_length(image_key) between 1 and 512),
  image_sha256    text check (image_sha256 ~ '^[0-9a-f]{64}$'),
  hint            text check (char_length(hint) <= 500),
  status          text not null default 'created'
                  check (status in ('created', 'extracting', 'extracted', 'checking', 'done', 'failed')),
  doc             jsonb,
  report          jsonb,
  crosscheck      jsonb,
  confidence      text check (confidence in ('high', 'medium', 'low')),
  models          text[] not null default '{}',
  input_tokens    integer not null default 0 check (input_tokens >= 0),
  output_tokens   integer not null default 0 check (output_tokens >= 0),
  cost_micros     bigint not null default 0 check (cost_micros >= 0),
  error           text check (char_length(error) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index ai_jobs_owner_idx on public.ai_jobs (owner_id);
create index ai_jobs_sha_done_idx on public.ai_jobs (image_sha256) where status = 'done';
create index ai_jobs_created_idx on public.ai_jobs (created_at desc);
alter table public.ai_jobs enable row level security;
