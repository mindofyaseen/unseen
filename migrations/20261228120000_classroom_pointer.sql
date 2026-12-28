-- classroom laser pointer (Unseen 2.0, item 1.10)
--
-- The teacher's last point, so a student whose browser follows the class by polling (no realtime
-- connection) still hears where the teacher points. seq counts the points, so each is said once.
-- Only the server writes it: the browser's update grant on classrooms stays (title, open).

set local lock_timeout = '5s';

alter table public.classrooms add column pointer jsonb
  check (pointer is null or (jsonb_typeof(pointer -> 'at') = 'array' and jsonb_array_length(pointer -> 'at') = 2 and jsonb_typeof(pointer -> 'seq') = 'number'));
