# Data classification

Every kind of data Unseen holds, how sensitive it is and how long it stays (WA-12, SEC07-BP01). Retention is enforced by `public.cleanup_expired()`, run daily (ADR-023).

**Classes:** `public` anyone may see it; `internal` ours, harmless if seen; `personal` names a person; `sensitive personal` a child's school work linked to a name.

| Data | Where | Class | Who can read | Kept |
|---|---|---|---|---|
| Teacher account (email, password hash, sessions) | `auth` schema (Amplify backend) | personal | The teacher; the platform | Until the teacher deletes the account |
| Teacher profile (display name, school) | `public.teachers` | personal | The teacher (RLS) | With the account |
| Published library diagrams | `public.diagrams` (status published) | public | Everyone | With the account |
| Draft diagrams | `public.diagrams` (draft) | internal | The owner (RLS) | With the account |
| Homework (task, code) | `public.assignments` | internal | The owner; students with the code | With the account |
| Homework submissions (first name, answer, score, replay) | `public.submissions` | sensitive personal | The teacher (RLS) | 180 days, or until the teacher deletes them |
| Live classes and their signals | `public.classrooms`, `public.classroom_signals` | personal | The teacher; students in the class | 2 days after the class expires (4 hours) |
| Study classes, students (first name), mastery, tests and answers | `public.study_*` | sensitive personal | The teacher (RLS); the student's own device token | Students unseen for 365 days are deleted; the rest with the account |
| Photo jobs (result, confidence) | `public.ai_jobs` | internal | The owner | Failed after 7 days, all after 90 days |
| Uploaded photos and PDF page images | S3 `uploads/` | personal (may show a page) | Server only, presigned | 30 days (S3 lifecycle rule `expire-unpublished-uploads`) |
| Narration audio | S3 `speech/` | public (made from trusted text only) | Anyone with the presigned link | Cache, recreated on demand |
| Challenge runs (score, path, input kind) | `public.challenge_runs` | internal (no name) | Server only | Kept for the impact numbers |
| Rate limit counters (hashed network and session) | `public.usage_counters` | internal | Server only | 30 days |
| Tutor and assistant questions, voice audio | Not stored | n/a | n/a | Never kept; voice recognition runs in the browser |
| Voice settings, sound profile, assistant memory, offline tours | The student's browser | personal, on device | The device only | Until the student clears them |
| Application logs | CloudWatch through Amplify | internal | Account admins | Amplify defaults; no names or question text are logged |

**Rules that follow:** students never have an account and give only a first name; no table stores a student's surname, email or photo of a face; personal rows are only reachable through RLS by their teacher; teachers can export (`GET /api/me`) and delete (`DELETE /api/me`) everything they own from the teacher page.
