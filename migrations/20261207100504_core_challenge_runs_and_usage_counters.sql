-- core challenge runs and usage counters
--
-- Both tables are written only by server code (route handlers through @aws-amplifygen3/db-js,
-- which connects as amplify_admin and bypasses RLS). RLS is enabled with no policies and no
-- grants for anon or authenticated, so the public Data API can neither read nor write them.

-- Anonymous Blindfold Challenge results that feed the public impact dashboard.
create table public.challenge_runs (
  id            bigint generated always as identity primary key,
  diagram_id    text not null check (char_length(diagram_id) between 1 and 64),
  target_kind   text not null check (target_kind in ('vertex', 'root', 'intersection', 'max', 'min', 'node')),
  -- Distance between the guess and the target, as a fraction of the visible plot diagonal (0 = perfect).
  error_ratio   double precision not null check (error_ratio >= 0 and error_ratio <= 2),
  score         smallint not null check (score between 0 and 100),
  duration_ms   integer not null check (duration_ms between 0 and 600000),
  used_haptics  boolean not null default false,
  input_kind    text not null default 'keyboard' check (input_kind in ('keyboard', 'pointer', 'touch', 'voice', 'gamepad')),
  created_at    timestamptz not null default now()
);
create index challenge_runs_created_at_idx on public.challenge_runs (created_at desc);
create index challenge_runs_diagram_idx on public.challenge_runs (diagram_id, created_at desc);
alter table public.challenge_runs enable row level security;

-- Fixed-window counters for rate limits and the paid-call budget circuit breaker.
-- subject is a hashed IP, a user id or 'global'; bucket names the limited action.
create table public.usage_counters (
  subject       text not null check (char_length(subject) between 1 and 128),
  bucket        text not null check (char_length(bucket) between 1 and 64),
  window_start  timestamptz not null,
  count         integer not null default 0 check (count >= 0),
  cost_micros   bigint not null default 0 check (cost_micros >= 0),
  primary key (subject, bucket, window_start)
);
create index usage_counters_window_idx on public.usage_counters (window_start);
alter table public.usage_counters enable row level security;
