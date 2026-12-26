-- private photo keys (ADR-067)
--
-- The photo step wrote the storage key of the picture into the diagram made from it
-- (meta.source.imageKey). A published diagram is public, and whoever holds a key can start a new job
-- on that private photo. The server keeps the key in ai_jobs.image_key, where only it can read, and
-- no longer puts it in the document. This removes the copies that are already stored.

set local lock_timeout = '5s';

update public.ai_jobs set doc = doc #- '{meta,source,imageKey}'
 where doc #> '{meta,source}' ? 'imageKey';
update public.diagrams set doc = doc #- '{meta,source,imageKey}'
 where doc #> '{meta,source}' ? 'imageKey';
update public.assignments set doc = doc #- '{meta,source,imageKey}'
 where doc #> '{meta,source}' ? 'imageKey';
update public.classrooms set doc = doc #- '{meta,source,imageKey}'
 where doc #> '{meta,source}' ? 'imageKey';
