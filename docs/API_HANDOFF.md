# Unseen: API handoff and working context

This is the one context file for everyone who works on Unseen, people and coding agents. It says what the product is, where the code stands, the rules and the full API contract. It was rewritten on 2026-12-28 against the rebuilt code on `main` (commit 58c1e46, "Rebuild the frontend and harden the backend"). When the API, a package export, a migration or an environment variable changes, update this file in the same change.

## 1. Where things stand (2026-12-28)

- **Code:** `main` on GitHub holds the partner's rebuild of the frontend and a hardened backend. The history was rewritten and the `docs/` folder, `CLAUDE.md` and `README.md` are no longer in git. They are kept locally and listed in `.git/info/exclude`.
- **Checks:** `npm run check` passes locally: 1266 unit tests passed, 8 skipped, in 140 files. GitHub CI is green: lint, types, unit tests, build, the migration test on Postgres 17 and the browser tests.
- **Preview:** <https://preview-ovj3--unseen.amplify.app> runs the rebuild since 2026-12-28 (deployment `6fx4zxm4ep`). All 12 migrations are applied, and both preview stacks run the new templates.
- **Production:** never deployed to. It needs the user's explicit yes.
- **Guardrail:** preview runs the Standard tier (version 3), which can check Urdu, Hindi and Arabic. Production is still Classic (version 2).

## 2. Rules

- Ask a human before production deploys, `git push --force`, deleting data or AWS resources, IAM changes and `local reset`. Preview deploys and ordinary pushes are fine.
- Amplify Gen 3 only: `aws amplifygen3`. Never `npx ampx`.
- Never edit an applied migration. Git stores `migrations/*.sql` byte for byte (`.gitattributes`: `-text`), because the database refuses a deploy when the bytes of an applied file change, line endings included.
- Every table gets its grants, RLS and policies in its own migration.
- Secrets only through `aws amplifygen3 var set --secret`. Never in code, `NEXT_PUBLIC_*` or committed files.
- Every Bedrock call sets `maxTokens`. All model output is validated with the Tactile schema.
- A response must start within about 23 seconds (`ANSWER_MS`). Longer work goes through `streamJson`.
- Audio must carry every feature alone. No task may depend on sight or vibration.
- Docs and comments in clear English, with no em dashes, no en dashes and no Oxford commas.

## 3. Code map

```
app/(site)/          21 pages (section 6)
app/embed/           the "hear this diagram" player for other sites
app/api/             43 route handlers, all wrapped in route() from server/http.ts
server/              server-only logic
  http.ts            route(), json(), cached(), readJson(), streamJson(), ANSWER_MS
  errors.ts          ApiError, found(), isTemporary(), describe()
  shapes.ts          shared request shapes: Answer, History, Cursor, Params, Language, Voice, Title
  guard.ts           LIMITS, enforce(), withEnvMax(), visitor()
  budget.ts          the daily AI budget (requireBudget)
  siteMap.ts         what each page says about itself on arrival
  ai/                tutor, assistant, extract, verify, page, spoken, guardrail, converse, jobs
  auth.ts db.ts realtime.ts media.ts speech.ts sources.ts privacy.ts maintenance.ts impact.ts ...
components/          access, film, impact, lab, learn, make, offline, page, settings, speak, stage, surface, teacher, ui
packages/
  tactile-schema/    Zod and JSON Schema for Tactile JSON
  engine/            sonification, haptics, navigation, speech, voice commands, Urdu tables
  curriculum/        60 hand built topics, practice, hints, exams, Urdu topic search
  braille/           UEB and Nemeth, tactile page layout, SVG and PDF
  relief/            STL relief export
  sdk/               typed client
infra/               environment.yaml, ops.yaml, security.yaml, tests/migrations.mjs
migrations/          12 SQL migrations (section 8)
tools/               audit, checks, deploy, eval, persona-sim
tests/e2e/           Playwright: a11y, classes, journeys, lab, library, offline, perf, rehearsal, speak, world
```

## 4. How every route behaves

- **Wrapper:** every handler is `route(name, run, unavailableWord?)`. `run` answers or throws. `ApiError(status, code)` becomes `{ "error": code }` with that status. A passing fault (network, throttling, a lost database connection) becomes `503` with the route's own word (`unavailable`, `tutor_unavailable` or `assistant_unavailable`) and `Retry-After: 5`. Anything else is a bug: `500 internal_error`, logged with where it happened.
- **Bodies:** `readJson` checks the JSON with Zod. A bad body is `400 invalid_body`. Bodies are limited to 64 KB, or 1 MB for a diagram, a homework answer or a class change (`DOC_BODY`). The bytes are counted, not only the header. Too big is `413 too_large`.
- **Database limits:** a size rule of a table is `413 too_large`. A per teacher or per class quota is `409 quota_reached`. A full table is `503 storage_full` (ADR-068).
- **Rate limits:** `429 rate_limited` with `Retry-After` in seconds. Limits count per visitor (a salted hash of the address) or per signed-in user.
- **Long work:** `streamJson` answers `200` at once and sends a space every 5 seconds, then the JSON. A failure is in the body as `error` and `httpStatus`.
- **Request id and timing (WA-F16, WA-F23):** every answer from `route` carries `x-request-id` (16 hex characters, made by the server; a caller's own header is ignored) and `Server-Timing: app;dur=<ms>`. Every JSON log line written while the request runs has the same `requestId`. A `5xx` body also carries `requestId`, so an error message can read it out ("Tell your teacher this code: ...") and support finds the log line. Redirects keep their own headers.
- **Caching:** `json()` is `no-store`. `cached()` is public, one hour by default.
- **Sign-in:** `requireUser` answers `401 sign_in_required`. `requireTeacher` also needs a teacher profile: `403 teacher_profile_required`. Students never have accounts. A study class student sends `x-student-token`.

### Common error codes

| Status | Codes |
| --- | --- |
| 400 | `invalid_body`, `invalid_doc`, `doc_fails_verification`, `invalid_task`, `invalid_practice`, `unknown_practice`, `not_in_test`, `confirmation_required` |
| 401 | `sign_in_required`, `unknown_student` |
| 403 | `teacher_profile_required`, `class_closed`, `test_closed` |
| 404 | `not_found`, `image_not_found`, `not_started` |
| 409 | `closed`, `class_full`, `finished`, `time_up`, `not_extracted_yet`, `quota_reached` |
| 413 | `too_large` |
| 422 | `invalid_equation`, `extraction_failed`, `page_unreadable` |
| 429 | `rate_limited` |
| 503 | `unavailable`, `tutor_unavailable`, `assistant_unavailable`, `daily_ai_budget_reached`, `model_busy_retry`, `storage_full`, `delete_failed` |
| 504 | `timed_out` |

## 5. Endpoints

Shared shapes (`server/shapes.ts`, `server/sources.ts`, `server/media.ts`):

| Shape | Definition |
| --- | --- |
| `DocSource` | One of `{ kind: "preset", id }`, `{ kind: "topic", id }`, `{ kind: "library", id: uuid }`, `{ kind: "job", id: uuid }` or `{ kind: "equation", ...equations }`. The server only reads diagrams it trusts. |
| `Voice` | `{ voice: string, style?: StyleId, speed?: 0.5 to 2 }`. An unknown voice or style becomes the default one. |
| `Language` | A speech language id from `SPEECH_LANGUAGES` (en, ur, hi, ar, es, fr). |
| `Answer` | `{ cursor, marks[], params, edges[] }`, as the engine grades it. |
| `History` | Up to 6 turns of `{ role: "student" \| "tutor", text: up to 600 characters }`. |
| `UploadKey` | `uploads/YYYY-MM-DD/<uuid>.(png\|jpeg\|webp\|gif)`. |

### Diagrams, photos and pages

| Method and path | Body or query | Answer |
| --- | --- | --- |
| `POST /api/uploads` | `{ contentType }` | `201` a presigned S3 POST and `maxBytes`. The browser uploads straight to S3. 30 an hour. |
| `POST /api/ai/jobs` | `{ imageKey, hint? }` | `201` a new Photo to Tactile job. 10 a day per visitor (`UNSEEN_AI_JOBS_PER_DAY`). |
| `POST /api/ai/jobs/{id}/extract` | none | Streamed. Step 1: the vision model reads the image. Safe to retry. |
| `POST /api/ai/jobs/{id}/check` | none | Streamed. Step 2: exact checks and the blind review. Safe to retry. |
| `GET /api/ai/jobs/{id}` | none | The job. The UUID is the key to it. |
| `POST /api/ai/page` | `{ imageKey }` | Streamed. A textbook page photo becomes `{ lesson, dropped }`. Needs the guardrail. Counts as one AI job. |
| `POST /api/diagrams/from-equation` | equations, `title?`, `locale?` | `{ doc, verification }`. Exact, no AI. `422 invalid_equation`. |
| `GET /api/diagrams/presets` | none | The verified examples in eight categories. Built once. |
| `GET /schema/tactile-v1.json` | none | The public Tactile JSON schema. |

### Tutor, assistant, tours and voices

| Method and path | Body | Answer |
| --- | --- | --- |
| `POST /api/tutor` | `{ source, question, history?, params?, cursor?, practice?: { id, rung }, language?, voice? }` | `{ answer, focus, outcome, language, audioUrl }`. Socratic, grounded on the diagram, guarded. Answers in the student's language when the guardrail tier can check it (ADR-061). Polly audio only for English. 300 an hour. Needs the daily budget. |
| `POST /api/assistant` | `{ text, source?, history?, params?, cursor?, memory?: { topics }, language?, voice? }` | `{ say, action, tool, focus, via, outcome, language, audioUrl }`. One entry point for everything a student asks. `action` is from a fixed whitelist. 600 an hour. The old `/api/voice-intent` route is gone; the assistant uses `server/ai/voiceintent.ts` itself. |
| `POST /api/tours` | `{ source, voice?, style?, speed? }` | `{ voice, style, engine, exactMarks, steps, synthesized }`. Polly narration of trusted text only. 240 an hour. |
| `GET /api/voices` | none | `{ languages, styles, speeds }`. Built once. |
| `POST /api/voices/sample` | `Voice` | `{ voice, style, engine, text, audioUrl }` with the language's fixed sample sentence. |
| `POST /api/voices/page` | `Voice` and `path` | `{ text, audioUrl }`: what the page says about itself (`server/siteMap.ts`). |

### Curriculum, study classes and tests

| Method and path | Body or query | Answer |
| --- | --- | --- |
| `GET /api/curriculum` | `?q=` optional | The tree of levels, subjects and topics, or `{ query, matches }` (Urdu names work, ADR-063). Cached. |
| `GET /api/curriculum/{topic}` | none | The topic with its diagram and practice tasks. Cached. |
| `POST /api/curriculum/{topic}/practice/{practice}` | `{ answer, hintsUsed }`, optional `x-student-token` | The grade. Stored only with a student token (`201`), else `200`. |
| `GET /api/curriculum/{topic}/practice/{practice}/hint` | `?rung=1\|2\|3` | The hint. Hand built, cached. |
| `GET /api/study-classes` | teacher | `{ classes }`. |
| `POST /api/study-classes` | teacher, `{ title }` | `201 { code }`. |
| `GET /api/study-classes/{code}` | teacher | The class mastery. |
| `PATCH /api/study-classes/{code}` | teacher, `{ title?, open? }` | `{ ok: true }`. |
| `DELETE /api/study-classes/{code}` | teacher | `{ deleted }` with every student and result. |
| `POST /api/study-classes/{code}/join` | `{ firstName }` | `201` with a token the browser keeps. Only its hash is stored. |
| `DELETE /api/study-classes/{code}/students/{id}` | teacher | `{ deleted }`. |
| `GET /api/study-classes/{code}/tests` | teacher | `{ tests }`. |
| `POST /api/study-classes/{code}/tests` | teacher, `{ title, practiceIds, minutes, extraPct }` | `201 { id }`. Every student gets the extra time share. |
| `GET /api/study-classes/{code}/tests/{id}` | teacher | The test results. |
| `PATCH /api/study-classes/{code}/tests/{id}` | teacher, `{ title?, open? }` | `{ ok: true }`. |
| `DELETE /api/study-classes/{code}/tests/{id}` | teacher | `{ deleted }`. |
| `GET /api/study/me` | `x-student-token` | `{ firstName, classTitle, topics }`. |
| `DELETE /api/study/me` | `x-student-token` | The student leaves and everything about them is deleted. |
| `GET /api/study/tests` | `x-student-token` | `{ tests }`. |
| `POST /api/study/tests/{id}` | `x-student-token`, `{ op: "start" }`, `{ op: "answer", practiceId, answer }` or `{ op: "finish" }` | Start fixes the deadline. Scores are not told until the end. |

### Homework, live classes and the challenge

| Method and path | Body | Answer |
| --- | --- | --- |
| `POST /api/assignments` | teacher, `{ title, doc, task: { kind, prompt, target? }, dueAt? }` | `201` with the six letter code. `kind` is `move_landmark`, `mark_points`, `set_params`, `connect` or `free`. |
| `GET /api/assignments/{code}` | none | The assignment without its answer key. |
| `POST /api/assignments/{code}/submit` | `{ studentName, answer, actions, durationMs }` | `201 { grade }`. The server grades again. |
| `DELETE /api/assignments/{code}/submissions` | teacher, `{ id }` or `{ studentName }` | `{ deleted }`. |
| `POST /api/classrooms` | teacher, `{ title, doc }` | `201` with the 6 digit code and the teacher's signal channel. |
| `GET /api/classrooms/{code}` | joined cookie | `{ snapshot }`. Polling fallback for students. |
| `PATCH /api/classrooms/{code}` | teacher, `{ params?, doc?, title?, message?, end? }` | `{ snapshot }` with `Server-Timing`. |
| `DELETE /api/classrooms/{code}` | teacher | `{ deleted }` with every signal. |
| `POST /api/classrooms/{code}/join` | `{ name }` | The class, and a cookie for its channel. |
| `POST /api/classrooms/{code}/signals` | `{ name, kind: "found" \| "help" \| "left" }` | `201`. |
| `GET /api/classrooms/{code}/signals` | teacher, `?after=` | `{ signals }`. Polling fallback for the teacher. |
| `POST /api/challenge/runs` | a challenge run | `201`. Anonymous. |
| `GET /api/challenge/runs` | none | Public totals. |

### Account, impact, LTI and health

| Method and path | Body | Answer |
| --- | --- | --- |
| `GET /api/me` | teacher, a fresh sign-in | Everything the account holds, as JSON. |
| `DELETE /api/me` | teacher, `{ "confirm": "delete my account" }` | `{ deleted: true }`. |
| `GET /api/impact` | none | Public totals since the first day (ADR-065). At most a minute old. |
| `POST /api/impact/touch-copies` | `{ format }` | `204`. A daily total per format only. |
| `GET` or `POST /api/lti/login` | LTI 1.3 login | A redirect to the course platform with a state and nonce cookie. |
| `POST /api/lti/launch` | the platform's form | `303` to the lesson, used once. Refusals are plain text pages. |
| `GET /api/health` | none | `200` when every required dependency is fine, else `503`. Never shows error details. |

## 6. Pages

`/` home, `/explore`, `/challenge`, `/equation`, `/photo`, `/page-lesson`, `/book`, `/surface`, `/learn`, `/learn/{topic}`, `/learn/class`, `/learn/class/test/{id}`, `/homework`, `/join`, `/teacher`, `/library`, `/voice`, `/impact`, `/offline`, `/privacy`, and `/embed` for other sites. What each page says on arrival and the names of its controls are in `server/siteMap.ts`. A test checks that every named control really is on its page.

## 7. Rate limits (`server/guard.ts`)

| Limit | Max | Window |
| --- | --- | --- |
| aiJob | 10 | day (`UNSEEN_AI_JOBS_PER_DAY`) |
| upload | 30 | hour |
| tutorQuestion | 300 | hour |
| assistant | 600 | hour |
| tourRequest | 240 | hour |
| fixedSpeech | 1200 | hour |
| pollyDaily | 600 | day, for the whole app |
| assignment, classCreate, studyClassCreate | 60, 30, 30 | hour |
| submission, classJoin, studyJoin, challengeRun | 600 each | hour |
| assignmentRead, practiceSubmit | 1200, 3000 | hour |
| studyRead | 600 | hour |
| classChange | 700 | minute |
| classStudent | 2400 | minute |
| impactEvent | 120 | hour |
| privacyRequest | 30 | hour |
| maintenanceDaily | 2 | day |

## 8. Database migrations

| Migration | What it does | Preview |
| --- | --- | --- |
| 20261207100504 core challenge runs and usage counters | challenge rounds and rate limit counters | applied |
| 20261207104434 ai jobs | Photo to Tactile jobs | applied |
| 20261207125357 teachers library homework | teachers, library diagrams, assignments, submissions | applied |
| 20261207221500 live classrooms | live classes and signals | applied |
| 20261209120000 data retention | `cleanup_expired()` | applied |
| 20261209160000 study classes mastery | study classes, students, mastery | applied |
| 20261210120000 study tests | timed tests and attempts | applied |
| 20261222204000 impact totals (ADR-065) | daily totals per metric, counted by triggers, never cleaned up | pending |
| 20261222204100 retention in batches (ADR-066) | cleanup in small batches that stop after 5 seconds; challenge runs kept 365 days | pending |
| 20261222204200 library and class access (ADR-067) | the database owns "last changed"; live classes server only; new indexes | pending |
| 20261222204300 storage limits (ADR-068) | per table budgets (750 MB in all) and per group quotas | pending |
| 20261222204400 private photo keys (ADR-067) | the photo key moves out of published diagrams | pending |

`infra/tests/migrations.mjs` runs every migration on an empty Postgres in CI and tests who may read what, the totals, retention, the storage limits and every SQL statement of the server.

## 9. Infrastructure changes in the rebuild (not deployed yet)

- `environment.yaml`:
  - The media bucket keeps no versions, and every object expires after 90 days at most (ADR-069).
  - The app may only read and write under `uploads/`, `speech/` and `tmp/`, and only photos may be deleted.
  - Production no longer allows `localhost` in CORS.
  - The approved Bedrock models are named in the template: Qwen3 VL, Nova 2 Lite and Claude Sonnet 4.6, through the US inference profiles.
  - The `BedrockModelPrefixes` parameter is gone.
- `ops.yaml` and `security.yaml`: both were extended. `security.yaml` (CloudTrail and GuardDuty) is still not deployed. GuardDuty is billed after its 30 day trial.
- `amplify.jsonc` pins `@aws-amplifygen3/adapter-nextjs@1.1.0`, because 1.1.1 broke deploys on 2026-12-24.
- CI checks advisories with `tools/audit/check.mjs`. An allowed advisory needs a reason and a review date.

## 10. Environment variables

| Group | Variables |
| --- | --- |
| Set by Amplify | `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, `AMPLIFY_DEPLOYMENT_ID`, `AWS_REGION` |
| Server | `UNSEEN_REGION`, `UNSEEN_MEDIA_BUCKET`, `UNSEEN_HASH_SALT` (secret), `UNSEEN_GUARDRAIL_ID`, `UNSEEN_GUARDRAIL_VERSION`, `UNSEEN_GUARDRAIL_TIER` (`CLASSIC` or `STANDARD`), `UNSEEN_AI_DAILY_BUDGET_USD`, `UNSEEN_AI_JOBS_PER_DAY` |
| Models | `UNSEEN_MODEL_EXTRACT`, `UNSEEN_MODEL_VERIFY`, `UNSEEN_MODEL_TUTOR`, `UNSEEN_MODEL_VOICE`, `UNSEEN_MODEL_SIM` |
| Live classes | `UNSEEN_EVENTS_HTTP`, `UNSEEN_EVENTS_REALTIME`, `UNSEEN_EVENTS_API_KEY` |
| LTI | `LTI_PLATFORMS` |
| Tools only | `UNSEEN_EVAL`, `UNSEEN_EVAL_ONLY`, `UNSEEN_EVAL_FRESH`, `UNSEEN_SIM`, `UNSEEN_SIM_URL`, `UNSEEN_SIM_TASKS`, `UNSEEN_SIM_CHANNEL`, `TEST_DATABASE_URL` |

## [NEW - UNSEEN 2.0]

Everything Unseen 2.0 adds, for wiring into the 3D UI later. Plan: `docs/product/UNSEEN_V2_PLAN.md`. Research behind it: `docs/research/VERIFIED_FACTS.md`.

### Where things go

- **Logic:** headless code in `core/v2/` and UI in `features/v2/`, both imported as `@/core/v2/...` and `@/features/v2/...`.
- **Partner's 3D UI:** `scenes/`, `components/stage/`, `components/film/` and `shaders/` are never edited by 2.0 work.
- **Tests:** `core/**/*.test.ts` and `features/**/*.test.ts` run with `npm run test`.
- **Deploy:** `tools/deploy/package.mjs` packs `core` and `features`.

### Hero contract (`features/v2/hero/copy.ts`)

`HERO_COPY` has three fields:

- `headline`: "Feel the Visuals".
- `subheadline`: "AI can tell you what a graph looks like. Unseen lets you hear it, trace it, walk it, and hold it in your hands, with no special hardware."
- `spokenIntro`: one line for screen readers.

It changes no page by itself.

### 1.1 Scene graph v2 (`core/v2/sceneGraph`)

**Schema** (`@unseen/tactile-schema`). Three optional element fields, so every v1 document stays valid and the public schema stays `unseen.tactile/v1`:

| Field | Values | Meaning |
| --- | --- | --- |
| `layer` | `1`, `2` or `3` | The lowest layer that shows the element |
| `lineStyle` | `solid`, `dashed` or `dotted` | How a line is drawn, felt and heard |
| `brailleCaption` | up to 80 characters UEB can write | The element's Braille label |

Also exported: `SceneLayer`, `SceneLineStyle`, `BrailleCaption`, `LAYER_IDS` and `AUTHOR_KEYS`.

**Who may set them:** only a person. The photo tool schema does not offer them, and `normalizeCandidate` deletes them from a model's answer. A `brailleCaption` goes through the spoken text filter like every other free text.

**API** (`@/core/v2/sceneGraph`):

`compileScene(doc, values?) => SceneGraph`. Deterministic: the same document always gives the same scene. The scene holds:
- `items`: `SceneItem { id, kind, role, layer, lineStyle, brailleCaption, authored }`. `role` is `shape`, `reference`, `keypoint` or `text`.
- Default layers:
  - Layer 1: shapes.
  - Layer 2: the axes (`axis-x` and `axis-y`) and key points.
  - Layer 3: labels and the `grid`.
- `layers[1 | 2 | 3]`: the ids each layer shows. Layers add up, so layer 2 includes layer 1.
- `gaps`: `{ elementId, kind: "undefined" | "jump" | "off_view", from, to }`. These are where a curve is not drawn.
- `holes`: `{ elementId, at }`. A single missing point, for example x = 1 on (x^2 - 1)/(x - 1).
- `keyPoints`: the computed and the author's key points.

`itemsOn(scene, layer) => SceneItem[]` lists the items one layer shows.

`gateScene(input, values?) => GateResult` runs four steps in order:
1. The schema.
2. `verifyTactileDoc`. Any `fail` stops the diagram.
3. Scene checks: layer 1 must hold a shape, and an author's caption must be writable in UEB.
4. The compile.

It answers `{ ok: true, doc, scene, report, warnings }` or `{ ok: false, issues: SceneIssue[] }`. A `SceneIssue` is `{ stage, message, path?, elementId? }`. Sound and every export start only from `ok: true`.

**Tests:** `core/v2/sceneGraph/sceneGraph.test.ts`. Every preset and all 60 curriculum diagrams pass the gate unchanged.

### 5.4 Urdu review sheet (`tools/urdu/sheet.ts`)

- **Write it:** `UNSEEN_URDU_SHEET=docs/urdu-review-sheet.csv npx vitest run tools/urdu`. The CSV is UTF-8 with a byte order mark, so Excel and Google Sheets open the Urdu correctly.
- **Columns:** area, key, english, urdu, then three for the reviewer: correct (yes/no), better Urdu, notes.
- **Rows:** 306 on 2026-12-28. They cover the spoken positions and modes, math phrases and words, assistant and voice replies, page names, help texts, voice commands in Urdu script and Roman Urdu, topic search terms and the tutor's fixed lines.
- **New exports**, read only:
  - `URDU_VOICE_TABLES` from `@unseen/engine`.
  - `URDU_TERMS` from `@unseen/curriculum`.
- **Test:** the sheet test fails if a table is missing or if an Urdu script row has no Urdu.

### 5.3 Keep-warm runbook

`docs/RUNBOOK_KEEPWARM.md` covers:
- why a backend pauses
- what keeps it awake
- the checks to run on 2027-01-14
- what to do if it pauses anyway

### Pages (all stand alone until the 3D UI links them)

Every page is in `PAGES` (`components/page/pages.ts`) and `STEPS` (`server/siteMap.ts`). The menu test leaves out `/v2/` links on purpose.

| Route | Component | What it does |
| --- | --- | --- |
| `/v2/lab` | `features/v2/lab/V2Lab.tsx` | The v2 Lab: layers, sonar, overview, music, textures, co-pilot, push to talk, tilt and finger, share link, exports. Reads `?preset=`, `?topic=` or `?molecule=` |
| `/v2/chemistry` | `features/v2/chemistry/ChemistryLab.tsx` | 12 molecules to walk atom by atom, and a builder from atoms and bonds |
| `/v2/check` | `features/v2/share/CheckPage.tsx` | Opens a check link and says whether the diagram is the one the teacher sent |
| `/v2/tlx` | `features/v2/study/TlxRecorder.tsx` | Raw NASA TLX for study sessions, kept in the browser, CSV out |
| `/v2/kit` | `features/v2/kit/KitBuilder.tsx` | Teacher kit: one ZIP with the STL, swell SVG, slate guide, glue stencil and a read me |
| `/v2/costs` | `features/v2/impact/CostsPage.tsx` | What each feature and output costs, with sources; study metrics show "pending" |
| `/v2/syllabus` | `features/v2/syllabus/SyllabusPage.tsx` | Topics mapped to Punjab, Federal and Sindh boards, each "to confirm" by a teacher |
| `/v2/tour` | `features/v2/tour/TourPage.tsx` | A spoken tour of the 2.0 features |
| `/v2/class` | `features/v2/classroom/ClassTools.tsx` | QR join code and the laser pointer for a teacher with an open class |
| `/v2/offline` | `features/v2/offline/LevelTours.tsx` | Save every tour of a level for offline in one step |

### Keys (`core/v2/keys/keymap.ts`)

No key of the engine changes meaning. `v2KeyToAction(e, mode)` asks the engine's keymap first and answers `null` for its keys. `isTypingTarget(el)` skips keys in fields. Keys work on an Urdu keyboard by `KeyboardEvent.code`.

| Key | Action |
| --- | --- |
| O | Overview: the gist, a sweep of every curve, then the number of key points |
| 1, 2, 3 | Layer 1 the shape; 2 adds axes and key points; 3 adds grid, labels and Braille |
| S | Sweep the current curve |
| X and Shift+X | Next or previous minimum or maximum |
| I and Shift+I | Next or previous crossing of two curves |
| B | The Braille line for this spot |
| P | Sonar ping |
| E | Export menu |
| Alt+U | Speech language, English or Urdu |

`V2_KEY_BINDINGS` lists them for help pages. The co-pilot box and push to talk take the same actions as words ("overview", "layer two", "sonar"); `routeUtterance` sends anything else to the tutor.

### Audio (`core/v2/audio`, `features/v2/audio`)

- `AudioArbiter`: channels `alert`, `mic`, `speech`, `earcon`, `tone`. `claim(channel)` returns a release; claims count. `gainOf(channel)` is the duck gain of the loudest active channel above it (`DUCK`: alert 0.1, mic 0, speech 0.25, earcon 0.6, tone 1). `mayStart`, `subscribe`, `reset`.
- `features/v2/audio/arbiter.ts`: the page's `arbiter`, `joinAudioBus()` (Stop resets every channel; the mic holds for 8 s) and `onChannel`.
- `V2Sound` (`features/v2/audio/player.ts`): `echoes`, `earcon`, `depth`, `gap`, `music`, `close`. Each run has its own gain, so Stop silences it.

### Headless modules (`core/v2`)

| Module | Exports | Notes |
| --- | --- | --- |
| `layers/layers.ts` | `layerView`, `announceLayer` | English and Urdu words |
| `prosody/prosody.ts` | `compileProsody`, `translateParts`, `toPlainText`, `toSsml`, `depthPitchHz`, `PAUSE` | MathCAT style pauses 200, 400, 800 ms. SSML carries breaks and rate only: Polly neural and generative voices refuse pitch, so depth is a Web Audio tone |
| `sonar/sonar.ts` | `sonarEchoes`, `describeEchoes`, `SONAR` | Echoes from near things, each also said in words |
| `calculus/music.ts` | `calculusMusic`, `chordHz` | Slope as pitch, curvature as a chord |
| `textures/textures.ts` | `TEXTURES`, `textureGain`, `textureEnvelope` | Solid, dashed and dotted lines sound different |
| `walk/earcons.ts` | `earconFor`, `distinct` | Atoms, circuit parts, food web and cell words |
| `chemistry/molecules.ts` | `MOLECULES`, `moleculeDoc`, `buildMolecule` | 12 molecules |
| `chemistry/parse.ts` | `parseMolecule(title, atoms, bonds)` | `"C H H H H"`, `"1-2 1=3 1#4"`, laid out by breadth first search |
| `copilot/router.ts` | `routeUtterance` | Tier 1 runs on the device; tier 2 goes to the assistant |
| `copilot/explain.ts` | `explainScene` | A spoken summary from the scene graph, no model |
| `exporters/mesh.ts` | `checkSolid`, `checkWatertight`, `frustum`, `circle`, `dome`, `toBinaryStl` | |
| `exporters/relief.ts` | `reliefV2`, `RELIEF_V2` | Heights in mm: axis 0.6, data 1.2, landmark 1.6. Braille domes 1.5 mm wide, 0.7 mm high. The result carries a watertight badge |
| `exporters/paper.ts` | `swellSvg`, `svgColours`, `slateLines`, `mirrorDots`, `slateGuidePdf`, `glueStencilPdf` | Swell SVG is black and white only, hatched areas, no text |
| `motion/tilt.ts` | `TILT`, `tiltSpeed`, `tiltStep`, `fingerX` | Tilt is off by default |
| `share/checkLink.ts` | `docFingerprint`, `checkLink`, `readCheckLink` | SHA-256, 12 hex characters; `/v2/check#d=...&f=...` |
| `study/tlx.ts` | `TLX_SCALES`, `rawTlx`, `snap`, `sessionCode`, `cleanLabel`, `makeSession`, `sessionsCsv`, `summary` | `summary` says "pending" with no sessions |
| `kit/zip.ts`, `kit/kit.ts` | `crc32`, `zip`, `zipNames`, `teacherKit` | Stored ZIP, no dependency |
| `impact/costs.ts` | `FEATURE_COSTS`, `OUTPUT_COSTS`, `studyMetrics` | Prices from sources; study metrics are pending until recorded |
| `syllabus/boards.ts` | `BOARDS`, `syllabusRows`, `confirmKey`, `syllabusCsv` | Every row "to confirm" |
| `classroom/pointer.ts` | `describePoint`, `pointerSound` | |
| `classroom/qr.ts` | `encodeQr`, `qrSvg` | Byte mode, level M, versions 1 to 10. Checked by decoding with OpenCV |

`features/v2/lite.ts`: `isLite`, `setLite`, `subscribeLite`, `LITE_KEY`. Lite mode skips the 3D and heavy sound.

### 1.10 Laser pointer (API)

`POST /api/classrooms/[code]/point`, body `{ "at": [x, y] }` (finite numbers). Needs the signed in owner of an open class that has not expired; limit `LIMITS.classChange`. Answers `{ version, seq }`.

- `pointClassroom` keeps only the last point in the new column `classrooms.pointer` (`{ at, seq }`, migration `20261228120000_classroom_pointer.sql`; only the server writes it) and publishes `{ type: "point", version, at, seq }` on the class channel. The version does not move on.
- `ClassSnapshot` gained `pointer?: { at, seq } | null`, and `ClassPointer` is exported. So a student who follows by polling hears the point too.
- `JoinClient` says each point once (assertive), by `seq`, for events and for polls. A point from before the student joined is not said.
- Errors: 401, 400 for a bad body, 404 when the class is not the caller's or is closed.

### Offline tours of a level (`/v2/offline`)

Closes the open part of ADR-064 (tours of a level were saved one by one).

- `core/v2/offline/levelTours.ts`: `saveLevelTours(topics, deps)` saves one tour at a time through injected `has`, `save` and `keepPage`, skips saved tours, stops on a full device or Stop, and returns a `TourResult` per topic. `levelToursSummary(results, total)` says what really happened.
- `features/v2/offline/LevelTours.tsx` uses the existing `/api/tours`, `saveTour` and `AUDIO_CACHE`, so the tours show on the Offline page as usual. With the browser voice or a screen reader there is nothing to save, and the page says so.

### v2 Lab behaviour found with the persona simulator (2026-12-28)

- A key pressed while no element that takes keys has focus (after the page opens, or on a heading after a link) goes to the diagram and moves focus there.
- On a diagram with curves, the position is said politely 700 ms after the arrows rest. It is not said between atoms or boxes.
- `layerHint(scene, layer, lang)` in `core/v2/layers` adds the next step after each layer: "Press 2 to add the key points.", "Press L for the next key point." or walk mode for molecules and networks. English and Urdu.
- H gives a short help first; H again reads every key.
- `vertexMeaning(doc, landmark, values, lang)` in `core/v2/layers/turn.ts`: when the cursor reaches a vertex the lab adds, politely, "This is the lowest point of the curve." or the highest, in English or Urdu.

### Tests against a deployed environment

`npm run e2e:live` runs `tests/live/` with `playwright.live.config.ts` against `UNSEEN_LIVE_URL` (preview only; a production URL is refused). Each run creates a teacher account and deletes it at the end.

### Engine change: grading a student's copy (2026-12-28)

`gradeHomework(doc, task, answer)` in `packages/engine/src/homework.ts` now returns `{ score: 0, items: [], summary: "Sent for grading.", graded: false }` when the task's target is missing or invalid (not for `free`). A student's copy never has the target, so before this `HomeworkSession.submit()` threw and nothing was sent. Server grading is unchanged.

### v2 classroom and chemistry pages (2026-12-28)

- `/v2/class` shows a QR code only once the class is read as open; a 404 says "No open class has the code ...".
- The class code, Atoms and Bonds fields carry their help by `aria-describedby`.
- Persona simulator: tasks `v2-offline` and `v2-class-qr`; each run appends to `tools/eval/results/persona-history.jsonl` and the report shows a pass rate per task.
- `tests/live/load.spec.ts` (with `UNSEEN_LOAD=1`) and `tests/live/homework.spec.ts`.

### Product essentials (2026-12-28, phase 14)

| Route | What |
| --- | --- |
| `/help` | First steps with and without a screen reader, every key from `KEY_BINDINGS`, the feedback form |
| `/accessibility` | Accessibility statement: aim (WCAG 2.2 AA, no outside audit), how it is tested, what is not ready |
| `/terms` | Plain terms of use |
| `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml` | `app/manifest.ts`, `app/robots.ts`, `app/sitemap.ts`; `UNSEEN_SITE_URL` sets the address (default the production URL) |
| `POST /api/feedback` | Body `{ page, rating 1 to 5, comment?, screenReader? }`. No account. Limit `LIMITS.feedback` (40 per network per hour). `server/feedback.ts` removes email addresses and phone numbers and keeps only a path of this site. Answers `201 { ok: true }` |

- Migration `20261228180000_feedback.sql`: `public.feedback`, server only (RLS on, no grants), kept 180 days by `cleanup_expired()` (now also returns `feedback`).
- The menu now lists every page: the 2.0 pages sit under Hear a graph, Lessons and For teachers; Help, Site tour, Accessibility and Terms under help. `/v2/lab` is called "Layered lab" and `/v2/tour` "Site tour".
- `VOICE_ROUTES` gained 13 routes (help, accessibility, terms, layers, chemistry, syllabus, tours, classtools, kit, check, workload, costs, sitetour). In Urdu replies a page with no Urdu name yet keeps its English name.
- Privacy: feedback added; backups 1 day; natural voice sound 90 days and Unseen's log 30 days (the stacks are deployed).
- Production AI spend is capped at 1 USD a day (`UNSEEN_AI_DAILY_BUDGET_USD`), preview too.

### Package changes

- `@unseen/braille` `layoutTactile`: a line uses `el.lineStyle` when set. Print items take an optional `ink: "grey" | "black"`; the PDF and SVG renderers draw black ink.
- `@unseen/tactile-schema`: the three optional fields of 1.1.

### 5.1 Eval golden set

`tools/eval/render.py` draws 50 cases (the first 15 unchanged, byte for byte). `cases.json` is written by the same script, so every expected value is computed, not typed. Results: `docs/proof/eval-report.json`.

### 5.3 Database checks (`infra/tests/migrations.mjs`)

Two more checks: a browser role that may update or delete a table may also read it (an update it cannot read matches nothing silently), and a teacher's update or delete of another's row leaves it as it was.

## [NEW - CORE DEEPENING] (2026-12-29, phase 16)

Headless engines only: no page, CSS or 3D change. Each folder has an `index.ts` and tests beside the code. A UI plugs in by importing them. Positioning line for docs and scripts: "The Cloud freed developers from hardware. Unseen frees blind students from hardware, and now teaches them the Cloud." Hero headline: "Feel the Visuals".

### Neuro audio (`core/v2/neuro`)

One set of rules every speaking or sounding feature follows.

| Export | Contract |
| --- | --- |
| `SAFE_BAND` | 180 to 1200 Hz. Every pitch stays inside it |
| `encodePoint(at, space, band?)` | `{pan, hz, mel, height, clipped, clippedAxis}`. x is the engine's `xToPan`; y is linear in Mel |
| `encodeElement(cls, at?, space?, band?)` | adds a timbre per element type or landmark kind (`ELEMENT_TIMBRE`, `LANDMARK_TIMBRE`), sine or triangle only |
| `chunkFacts(facts, 4)` | breaths of at most `MAX_BREATH` = 4 facts, balanced (5 facts become 3 and 2). `assertBreaths` throws on a bad breath |
| `spokenBreaths(breaths, pauseMs = 800)` | `ProsodyPart[]` with a breath pause between breaths |
| `withStructuralPauses(parts)` | pauses at fractions, powers, brackets and depth changes held at 250 to 500 ms. Before "equals" stays 800 ms; between sum terms 200 ms |
| `DisclosureGate` | `request(sceneId, layer)` gives `{allowed, reason, suggest?, message}`. Layer 2 needs layer 1; layer 3 needs 1 and 2, or only 1 for a power user. Serializable |
| `PredictionGate` | `ask(item)`, `hint`, `predict`, `skip` (allowed after `skipAfterHints` hints), `reveal` (refused before a guess or a skip), `recall`, `summary()` with the retention delta. Items are numeric `{truth, tolerance}` or choice `{truth, options}` |
| `assignStreams(n or descriptors)` | up to 4 streams, each with its own timbre, modulation (0, 4, 7, 11 Hz), pan offset and pitch (at least 5 semitones apart). More than 4 returns `too-many-streams` with advice. `separationScore(a, b)` |
| `CALM`, `auditSound`, `auditLibrary` | calm audio rules: peak gain, attack, no held sawtooth or square, slow beating only, FM index at most 3.5, pentatonic. Every `SOUND_LIBRARY` sound passes (a test) |

Sound changes in `@unseen/engine` `SOUND_LIBRARY` (ids and meanings kept): `boundary` is a soft double tap, not a buzz; `time-up` is a falling chime, not a gong; `node` is softer; `error` is pentatonic.

### Document reader and AI Conductor (`core/v2/reader`)

- `DocumentStream {id, title, blocks}`. Blocks: `prose`, `heading`, `mcq`, `math_equation`, `table`, `diagram_ref`, `handwritten_note`. `parseDocumentStream` checks it. `fromPageReading(reading, id)` turns the existing page reader output (and book pages) into a stream and finds simple multiple choice questions.
- Reading position: `ReadingCursor {blockIndex, sentenceIndex, charOffset}`. `pause(stream, cursor, {byWord?})` gives a `ResumeState` (stream id, block id, cursor, the sentence text and the word). `resume(stream, state)` gives back the exact cursor, or the nearest match when the stream changed (`match`: exact, moved, similar, block, nearest).
- `interceptAt(stream, cursor)`: at a `diagram_ref` it returns `handoff` (the checked doc and scene) or `describe` (spoken words and a suggestion, `exact_input` or `verify_by_teacher`) when the doc is missing, invalid, low confidence or geometry is low. The resume point is the start of the next block.
- `createConductor(doc, resumeState, options)`, then `next(input?)` gives `{step, breaths, speak, cues, done, awaiting?, resume?}`. Steps: overview (a 2 second sweep and one orienting sentence), layers 1, 2 and 3, a guess about the key landmark (the reveal waits for it), then a resume signal with the exact `resumeState`. Inputs at any time: `skip`, `repeat`, `back to reading`.

### Math scratchpad (`core/v2/scratchpad`)

- State is serializable: `emptyScratchpad`, `loadScratchpad`, `addStep`, `editStep`, `removeStep`, `undo`, `redo`, `recall(state, 1..9)`, `listSteps`.
- Keys (`SCRATCHPAD_KEYS`): Alt+1 to Alt+9 recall a step, Alt+0 reads all steps, plus undo and redo.
- `checkStep(prev, next)`: `consistent`, `inconsistent` (with a witness value) or `unknown`. Linear equations are solved exactly with fractions. It never says consistent when unsure.
- `readStep(index, step)`: "Step 2: 2 x equals 10" as plain text and prosody parts. `readAll` uses `chunkFacts`.

### Ingest (`core/v2/ingest`)

- `parseWhatsApp(text, options?)`: Android (12 and 24 hour) and iOS exports, narrow spaces and direction marks, multi line messages, system lines, media and links, English and Urdu text. Day or month order is decided over the whole file (`dateOrderCertain` says if it was sure). `toDocumentStream(chat, {id})` makes a stream with a heading per day.
- `evaluateHandwriting(reading or segments)`: flags unclear parts for a teacher to check. The student hears "I could not read this part clearly" instead of a guess. `normalizeHints` suggests rotation and contrast. `toHandwrittenBlocks` makes stream blocks. No new model call.

### Voice brain (`core/v2/voiceBrain`)

- `BrainContext` (Zod, strict): page, document position, diagram and layer, scratchpad, playground, class role, the last 5 actions. `applyEvent(ctx, event)` is pure. Changing page clears the diagram and playground; the document, scratchpad and class stay.
- `BrainAction` = every existing `VoiceAction` plus `reader`, `scratchpad`, `classroom` and `playground` actions. `isBrainAction(value, ctx)` also checks the action is allowed here; `allowedActions(ctx)` lists them.
- `route(phrase, ctx)`: tier 1 (no model, synchronous) for the new phrases ("open my PDF", "resume reading", "next diagram", "repeat step 2", "undo", "send to teacher", "add a queue", "connect A to B", "run simulation", "what if I remove the cache", "read my steps") and then every existing command. Tier 2 returns a `GroundedRequest`. Tier 0 is a calm reply when the phrase cannot run here.
- `buildGroundedRequest(phrase, ctx)`: only the allowed labels and the active context, one forced tool, `maxTokens` 300. `parseGroundedReply(raw, ctx)` accepts only an allowed action.
- Speak wiring (`components/speak/brain.ts`): one `BrainContext` per tab, moved on with `navigate` on each path change. Pages report with `dispatchEvent(new CustomEvent("unseen:brain", {detail: BrainEvent}))` (for example `open_document`, `read_position`, `scratchpad`, `open_playground`). `understand` calls `route` first: tier 1 page actions run, tier 0 replies are spoken, tier 2 and every old command go the old way.
- Page actions (`components/speak/actions.ts`): reader, scratchpad, classroom and playground actions are offered as `CustomEvent("unseen:brain-action", {detail: {action, say?, take(say?)}, cancelable: true})`. A page takes one with `preventDefault()` or `take()` within 300 ms. If none does, Speak opens the owner (`/v2/reader`, `/v2/scratchpad`, `/v2/cloud`, `/join`) and says "That works on the reader page. Opening it now. Say it again there."

### AI provider interface (`server/ai/providers`)

- `AIProvider {id, limits: {maxTokensCap}, complete(request)}`. `ProviderRequest` needs `maxTokens`. Errors are one of `budget`, `throttled`, `blocked`, `timeout`, `invalid`, `unavailable`, with a fixed safe message.
- `bedrockProvider(chain, options)` is the only provider: `converseWithFallback` (Nova 2 Lite then Qwen3 VL for voice), the daily budget, the guardrail on request and a schema check of tool output. `runProviderContract(factory)` is the test any future provider must pass. Decision of 2026-12-29: no OpenAI adapter.
- `chooseIntent` in `server/ai/voiceintent.ts` now calls the provider. Same results, except a tool answer with an invalid extra field is now `none`.

### Geometry honesty (photo jobs)

- `meta.categoryConfidence?: {category, level, reason, suggest?}[]` in the Tactile schema (optional; categories `geometry`, `function`, `circuit`, `chart`, `other`). Only the server writes it: it is removed from the model's tool schema and from any model answer.
- Photo jobs only: geometry is always `low` with `suggest: "exact_input"` and a check `geometry.photo` (warn). A diagram that is only geometry has its overall confidence capped at `medium`, so it stays a draft. Graphs and circuits are unchanged.
- Side effect: the cache reuses only high confidence results, so a repeated shape photo is extracted again.

### Backup and restore drill (`tools/ops`)

- `node tools/ops/backup.mjs --env production --out <folder outside the repo>` runs `aws amplifygen3 db dump --data-only` and writes a `.sha256`. It refuses a folder inside the repo.
- `node tools/ops/restore-drill.mjs --file <dump>` checks the checksum, loads the rows into the local backend inside a rolled back transaction and prints row counts and the time taken.

### AWS Playground by Ear (`core/v2/cloud`)

A cloud lab taught by voice. Everything runs in the browser: no AWS call, no account, no bill. Every latency, capacity and cost number is a teaching model, not a measurement (`MODEL` in `simulator.ts`).

- **Catalog** (`services-50.json`, `catalog.ts`): exactly 50 services in 6 families (compute 9, storage 10, network 9, integration 6, security 8, AI and monitoring 8). Each has a plain role, a unique everyday analogy, a latency profile, a cost tier, links it allows and blocks (with a calm reason), failure modes and an unlock stage. Stages are cumulative: 8, 25 and 50. Stage 1 is Amplify, API Gateway, Lambda, S3, DynamoDB, SQS, WAF and ElastiCache. `loadCatalog`, `byId`, `byFamily`, `unlocked(stage)`, `search(query)` by name, alias or analogy. Actors (`user`, `device`) are not services.
- **Graph and simulator** (`graph.ts`, `simulator.ts`): `CloudGraph {nodes, edges, regions?}`. `validateGraph` and `canLink` refuse unsafe or impossible links with a reason (for example a visitor straight to a private database). `simulate(graph, traffic)` gives `latencyMs`, `p95LatencyMs`, `throughputRps`, `costScore` and tier, `securityScore`, `availabilityScore`, `bottlenecks`, paths and notes. Network: same region 20 ms, near 150 ms, far 250 ms; cache hit about 40 ms; Lambda cold start 1200 ms; a model call 1800 ms. `whatIf(graph, traffic, change)` gives before, after, exact deltas and a short spoken summary. `compare(planA, planB, traffic)` gives a winner per metric and 4 summary lines. Deterministic: the same input gives byte for byte the same output.
- **Levels** (`stories.ts`, `curriculum.ts`, `crises.ts`, `underhood.ts`):
  - Level 0 "What is the Cloud?": 4 two voice stories (narrator Joanna, student Matthew) with no acronyms and no service names, each ending in a guess (`PredictionItem`).
  - Level 1 "First Live Build": 3 guided builds (static website, photo upload app, API with database). `applyStep(build, i, graph)` checks each step.
  - Level 2 "Real Pressure": 5 calm crises (traffic rush, open shelf, cost leak, region dark, leaked secret). `pressure`, `briefingBreaths`, `evaluateFix`, `debrief`.
  - Level 3 "Under the Hood": `revealNames`, `summary`, `cloudFormationSnippet` (a teaching sketch, refused unless asked) and 5 exam questions.
  - Progress is plain JSON: `newProgress`, `loadProgress`, `isUnlocked`. Level 1 opens after the stories, level 2 after the builds, level 3 after 3 crises.
- **Mentor** (`mentor.ts`, `blueprints.ts`, `interview.ts`): `resolveProblem(text)` maps 35 everyday problems to a service ("someone may steal my database password" gives Secrets Manager). `createWhiteboard(blueprint)` adds one part a step, at most 4 facts a breath, and waits for `confirm()` or `reject()`. `explainNode` uses only the plan, the catalog and the simulator. Blueprints: Unseen's own architecture, ride sharing, messaging. `reviewDesign(graph, scenarioId)` gives strengths, missing security, cost traps and the next two services.
- **Export** (`export.ts`): `toTactileDoc(graph, title)` lays the plan out as node, edge and label elements (subject `cs.cloud`). The four exporters (`swellSvg`, `slateGuidePdf`, `glueStencilPdf`, `reliefV2`) accept it.

### Live outage drill (live class)

- Students' channel: `{type:"trigger_outage", version, drillId, scenarioId}` and `{type:"outage_resolved", version, drillId, by}`. Like the pointer, they carry the current version and do not raise it.
- Teacher's channel: `StudentFixEvent {type:"student_fix_submitted", id, name, drillId, fix:{changes}, at}`. `TeacherChannelEvent = TeacherEvent | StudentFixEvent`; the teacher UI must use it to hear fixes.
- `POST /api/classrooms/[code]/drill` (teacher, sign in, `classChange` limit): `{action:"trigger", drillId, scenarioId}` or `{action:"resolve", drillId, by}`. 200 `{version, drill}`; 400 bad body; 401; 404 not this teacher's live class; 409 `no_drill`.
- `POST /api/classrooms/[code]/signals` also takes `{name, kind:"fix", drillId, fix:{changes:[1 to 5 lines of at most 120 characters]}}`: 201 `{ok:true}`, sent to the teacher channel only (not stored, so the teacher's polling list does not show fixes); 409 `no_drill`.
- `ClassSnapshot.drill?: {drillId, scenarioId, resolved, by} | null`, so polling students see the drill. It is kept in the existing `pointer` JSON column (no migration). With no point yet the column holds `{at:[0,0], seq:0}`, which the snapshot reports as `pointer: null`.
- Pure reducers in `core/v2/cloud/drill.ts`: `studentDrillReducer`, `teacherDrillReducer` (time to resolve from given timestamps), `drillEventsFromSnapshot` and calm spoken lines.
- UI: the teacher's live section has an Outage drill group (`components/teacher/DrillPanel.tsx`: crisis select, Start drill, fixes as they arrive, Resolve drill by a student or nobody). The join page shows the briefing and a fix form of up to 5 lines (`app/(site)/join/StudentDrill.tsx`); the start line, the briefing and the end are spoken.

### Small page fixes from the persona simulator (2026-12-29)

- Lab (`components/lab/DiagramLab.tsx`): an arrow key before Start now starts exploring ("Starting the Lab..."), instead of only saying how to start.
- Book (`/book`): the limit (30 pages a run, 60 MB) is said before a file is chosen and is the PDF field's description.
- `tools/persona-sim`: a refused action now shows what the model tried.

## [NEW - PAGES AND TWISTS] (2026-12-29, phases 17 and 18)

Every page below lives in `app/(site)/v2/<name>/page.tsx` with its parts in `features/v2/<name>/`. Each is in `PAGES`, the menu groups, `VOICE_ROUTES`, `server/siteMap.ts`, the sitemap, the feedback form, `tools/checks/targets.json` and the axe list in `tests/e2e/v2.spec.ts`. No page calls a paid route.

| Page | What it does | Keys and storage |
| --- | --- | --- |
| `/v2/reader` Document reader | PDF, page photo or WhatsApp `.txt` becomes one `DocumentStream`, read sentence by sentence; the Conductor takes over at a diagram and hands back | Space, N, P, S, D, Escape; at a diagram N, S, K, B. Place in `unseen.reader.<streamId>` |
| `/v2/scratchpad` Math scratchpad | Steps typed or dictated, each checked against the one before | Alt+1 to Alt+9, Alt+0. `unseen.v2.scratchpad`. `ScratchpadPanel` takes `{storageKey?, compact?}` |
| `/v2/cloud` AWS Playground by Ear | Levels 0 to 3: stories, builder, crises, under the hood (real names, CloudFormation sketch, exam, design review); mentor, "Hear it breathe" and touch export | `unseen.v2.cloud` |
| `/v2/lights-out` Lights Out | A sighted visitor gets 2 minutes in the dark for one of three tasks, then an honest end card | Escape stops. Best time in `unseen.lightsout.best` |

- Voice brain on pages: the reader takes `reader.*` offers and reports `open_document`; the scratchpad panel takes `scratchpad.*` offers and reports its step count.
- Outage drill UI: teacher `components/teacher/DrillPanel.tsx` inside `LiveSection`; student `app/(site)/join/StudentDrill.tsx`. Both speak every change.
- `core/v2/cloud/sonify.ts`: `breathe(graph, traffic)` gives a calm `Score` (pulse is traffic, echo is wait, stumble is a bottleneck, drip is idle cost, tap is a cache hit); `compareBreath` and `breatheWhatIf` play before then after. `auditScore` checks the calm rules.
- `core/v2/cloud/track.ts`, exported as the namespace `track`: 30 practice questions over the four public Cloud Practitioner domains, a Leitner scheduler and a NOTICE that it does not certify anyone.
- `@unseen/engine` now exports `renderSpec(ctx, spec, opts)`, which plays any `SoundSpec`; `renderSound` uses it.

## [NEW - POLISH AND DEMO] (2026-12-30, phases 20 and 21)

- Reader: `toggle` and `pause` take an optional `heardMs`. A pause after 70 percent of the expected time of a sentence (`expectedMs`, about 160 words a minute) moves the saved place to the next sentence. `ReaderClient` takes `embedded` (no main landmark or h1) for use inside another page.
- Conductor: `STEP_CUES` in `features/v2/reader/ConductorPanel.tsx`, one soft pentatonic cue per step, played with `V2Sound.earcon`.
- `/learn` filters write the address with `window.history.replaceState`, so focus stays on the changed list.
- `/demo` Three minute demo (`features/demo/`): six stops (Lights Out, reader, scratchpad, cloud breathing before and after a cache on the simple API build, ending with steps for `/v2/cloud/studio` (`STUDIO_LINES` in `steps.ts`), a local outage drill, what is real). Each stop has Do it for me. Done flag in `unseen.demo.done`. Linked from Home and `/v2/tour`.
- `/start` Start here (`features/start/`): five step first run, done flag in `unseen.start.done`, linked from Home.
- README.md is now in git.

## [NEW - CLOUD STUDIO AND COACH] (2026-12-31, phases 27 to 30)

- Page `/v2/cloud/studio` (`features/v2/studio/`): missions or your own idea, a half plan to finish in `Builder`, build by talking, ask the coach, hints, a challenge and teach back. State in `unseen.v2.cloud.studio`. `Builder` takes an optional `heading` (a string gives an h3, an empty string none).
- Pure core `core/v2/cloud/coach/`: `coachFacts`, `holeOut`, `missingWords`, `isRestored`, `BuildOp`/`BuildOps`/`applyOps`, `MISSIONS`, `pickChallenge`, `challengeStart`, `checkFix`, `RUBRIC`, `rubricFor`, `markByWords`, `hintFor`.
- `POST /api/cloud-coach` (`server/ai/cloudCoach.ts`), one body with `mode`:
  - `ask` {graph, question, history, missionId?, rung?, brief?} gives {answer, core?, outcome}. With `brief: true` (fast listener mode, "Point first" in the studio) the model also gives `core`, the point in at most six words, clipped to six words in code. Core and answer pass one output check together; the hint ladder word check covers the core too. `core` is absent on any fallback or withheld answer and when `brief` is off. The page keeps the setting in `unseen.v2.cloud.fast` (`features/v2/studio/fastListener.ts`), says the core first and the rest on "Say more".
  - `idea` {idea?, missionId?} gives {title, half, full, holes, missing, from, missionId, said, outcome}
  - `build` {graph, words} gives {graph, done, refused, said, outcome}
  - `challenge` {before, after} gives {challenge, fixed, better, worse, said, outcome}
  - `teachback` {concept, words} gives {shown, missing, said, outcome}
  The AI only writes words and proposals; `validateGraph`, `applyOps` and `checkFix` decide. `ask` is grounded on the plan's facts plus the general idea and rubric points of each kind of part already in the plan (`conceptNotes`), never the missing part. With no hint level a closing question is dropped before the output check, so the check sees exactly what is spoken. Guardrail on input and output, maxTokens 400 to 1200, limit `cloudCoach` (300 an hour per network), the daily AI budget. Model chain `UNSEEN_MODEL_COACH`, else the tutor's. 429 and 503 are said on the page; building, missions, hints and challenges work offline.
- Golden set `tools/eval/cloud-coach.eval.ts` (live, `UNSEEN_EVAL=1`).

## [NEW - COACH RETRY, PROMPT VERSIONS, MODEL CATALOG] (2027-01-01)

- `ask`: when the output check refuses only for relevance (reasons exactly `grounding:RELEVANCE:BLOCKED`, see `refusedOnlyForRelevance`) and a model plus one check still fit before the deadline, the answer is made once more with the rule to answer the exact question in the first sentence, then checked again. At most one new try, never for a grounding or content refusal; the core is remade with it. Logged as `coach retry` with step `coach_ask_retry` (reasons and scores only), and the Bedrock call as step `coach_ask_retry`, attempt 2. `costMicros` counts both calls. The response shape is unchanged.
- Prompts: every coach system prompt lives in `server/ai/prompts.ts` with a version id `<id>@<date>` (`coach_ask`, `coach_brief`, `coach_ask_retry`, `coach_idea`, `coach_build`, `coach_challenge`, `coach_teach`, `coach_shared`). Change the date when the text changes.
- `converseWithFallback` takes an optional `promptVersion`, written as `promptVersion` on the `bedrock call` log line only when given. Coach calls give the parts joined by plus signs, for example `coach_ask@2027-01-01+coach_shared@2027-01-01`. Other callers are unchanged.
- Model catalog `server/ai/models.ts`: `COACH_MODELS` (id, purpose, the `PRICES` key in `server/aws.ts` that `costMicros` uses) and `coachChain()`.
- Golden set part `brief` (`UNSEEN_EVAL_PARTS=questions,brief`): the questions marked `brief: true` asked with `brief`; a pass is answered, a core of one to six words and the answer still matching.

## [NEW - STUDIO POINT FIRST, BRAILLE DISPLAY, STUDIO VOICE] (2027-01-01)

- Point first everywhere in `/v2/cloud/studio`: the checkbox is now at the top of the page (same key `unseen.v2.cloud.fast`). `useStudio()` gives `sayLong(text, core?)`, `sayMore()`, `more`, `fast` and `setFast`. Mission words, What is my plan?, the challenge briefing and verdict, teach back, the mental map, the architect check, Read the card, Build by talking and the coach's answer all go through `sayLong`. One Say more button sits in Your plan and says the rest of the last long message. `splitAnswer` in `fastListener.ts` is gone; `splitLong` in `useStudio.ts` replaces it (a core from the server still wins, with the whole answer as the rest).
- Pure helper `pointFirst(text, names?, max = 6)` and `pointFirstWords(p)` in `core/v2/cloud/coach/pointFirst.ts`: a message of 12 words or fewer is said whole; else the core is the first clause of at least two words, clipped to six words but never through a part name (`partNames(graph)`). A whole clause leaves what follows as the rest; a clipped clause keeps the whole message as the rest.
- Braille card on a refreshable display: Send to Braille display, Previous line and Next line (`features/v2/studio/DisplayLines.tsx`), shown only where WebHID exists. It uses `connectBrailleDisplay` from `components/lab/brailleDisplay.ts`, the same path as the lab's Braille line. Each card line is UEB wrapped to the display's cells; pan keys and the joystick move too.
- Voice brain: new playground ops `STUDIO_OPS` = `walk_path`, `check_path`, `read_card`, `say_more`, `check_build` (labels `playground.<op>`). They are allowed only when `ctx.page` is `studio`; elsewhere the strict phrases get `STUDIO_ONLY_REPLY` and "say more" falls through. Phrases: "walk a path", "mental map", "check my path", "read the card", "braille card", "say more", "tell me more", "check the build". The studio takes them with `useStudioVoice(op, run)` (`features/v2/studio/voice.ts`) over the existing `unseen:brain-action` offer.

## [NEW - OFFLINE 2.0, DESK, TEACHER GUIDE] (2026-12-30, phases 23 to 25)

- Offline: `public/sw.js` `PAGES` and `components/offline/inventory.ts` `BUILT_IN` now also keep `/v2/reader`, `/v2/scratchpad`, `/v2/cloud`, `/v2/cloud/track`, `/v2/tour-maker`, `/v2/lights-out`, `/start` and `/demo` from the first visit. The reader's sample and WhatsApp chats work offline; its PDF and photo paths need the server. Keep both lists and `components/offline/sw.test.ts` in step.
- `/v2/desk` Homework desk (`features/v2/desk/`): the reader (`ReaderClient embedded`) and the scratchpad (`storageKey "unseen.desk.<streamId>"`) side by side; F6 moves between them. `workingText` in `working.ts` makes the plain text that Copy for WhatsApp and Download as text send. The last homework is kept in `unseen.desk.last`. The `open_document` brain event now carries an optional `title`, which the context does not keep.
- Teacher guide: `components/teacher/QuickStart.tsx` with the pure `quickSteps.ts` (four steps: pick a diagram, set homework, share the code, open a live class). It shows when there is no homework or after Show the guide; Hide is kept in `unseen.teacher.guide.hidden`. `LiveSection` takes `onOpenChange(open)`, which `TeacherClient` passes on as `liveOpen`.

## [NEW - NO UI YET: FOR THE FRONTEND PARTNER] (2027-01-01)

A list of everything the core team built that has no screen yet, or a screen nobody can reach from a menu. Found by a scan of the code on 2027-01-01 (commit 31e4434): every route in `app/api` was checked for a caller in `features/`, `components/` and `app/(site)/`, and every exported function in `core/v2` for a use outside tests. Each row says what it does, how to call it and what a good screen must do. The accessibility contract in section 2 holds for every row: keyboard only, everything said in one polite live region, audio alone carries every task.

### A. Built and tested, no screen at all

| What | Where | How to call | What the screen should do |
| --- | --- | --- | --- |
| Cross-modal encoder: one fixed rule turns a place and a kind of object into a sound (x to stereo pan, y to pitch on a Mel curve, the element or landmark to a timbre) | `core/v2/neuro/encoder.ts` | `encodePoint(at, space, band?)` gives `{pan, hz, mel, height, clipped, clippedAxis}`; `encodeElement(cls, at?, space?, band?)` gives `{timbre, point?}`; `pitchOfHeight(t, band?)`; `SAFE_BAND` | Used by no engine yet. Best home: the 3D scene and the v2 Lab, so a point in 3D and the same point in the lab sound the same. A "sound legend" panel that plays each timbre with its name would let a student learn them. |
| SSML for Polly from math prosody (pauses 200, 400 and 800 ms, rate 50 to 200 percent) | `core/v2/prosody/prosody.ts` | `toSsml(compileProsody(source), ratePercent)` gives a `<speak>` string | `compileProsody` is used (reader, scratchpad, co-pilot) but the SSML is never sent to Polly. A "Read this formula in a natural voice" button would need a small server route too (core team, ask first). |
| Voice brain tier 2: a grounded model pick of one allowed action when the local router does not understand | `core/v2/voiceBrain/grounded.ts` | `buildGroundedRequest(phrase, ctx)` gives `{system, messages, tool, maxTokens}`; `parseGroundedReply(raw, ctx)` checks the model's answer | The router returns tier 2, but today tier 2 goes the old way (the assistant, `server/ai/voiceintent.ts`). No route sends this request. Core team work first (a route with guardrail and budget), then the speak panel can say "Did you mean ...?" with `CLARIFY_REPLY`. |
| Calm sound audit: checks every earcon against the calm rules (pentatonic, no fast beating, no loud low rumble) | `core/v2/neuro/calm.ts` | `auditLibrary()` gives the problems per sound; `auditSound(spec)` for one | A test uses it today. A teacher or designer page "Sound check" could list each sound, play it and say whether it passes. Low priority. |

### B. Route only: the screen uses the same data without the route

These work and are documented in section 5. The pages read the data directly from the package, so the routes have no caller in the UI. The 3D UI or another client can use them.

| Route | Gives | The page that shows the same thing |
| --- | --- | --- |
| `GET /api/curriculum/{topic}/practice/{practice}/hint?rung=1\|2\|3` | `{rung, text}`, hand built, cached | `app/(site)/learn/[topic]/TopicClient.tsx` imports `hintFor` |
| `GET /api/diagrams/presets` | `{categories: [{id, title, docs}]}`, static | `features/v2/lab/V2Lab.tsx` and the tour maker import `presets()` |
| `GET /api/health` | health for the alarms | none needed |
| `GET /api/lti/login`, `POST /api/lti/launch` | LTI 1.3 launch from a school's LMS | none needed: the LMS opens it |

### C. A page exists but no menu links to it

Reachable only from the site map (`components/ui/siteMap.ts`) or by its address. The 3D home or the menu should link them.

| Page | What it is |
| --- | --- |
| `/v2/check` | Check a shared diagram: see what a student heard |
| `/v2/offline` | Offline tours of a level, saved on the device |
| `/v2/syllabus` | Syllabus by school board, with CSV |
| `/v2/tour` | The guided tour of Unseen 2.0 |

### D. Built today with a screen (for context)

Everything in the Cloud studio (`/v2/cloud/studio`) has a screen: missions, Builder, build by talking, coach, hints, challenge, teach back, Mental map (`RecallPanel`), Architect and builder (`ArchitectPanel`), Braille card with download and display (`BrailleCard`, `DisplayLines`) and Point first. Known limits: the Braille card is UEB grade 1 only; Architect and builder is one device only (two devices would need a realtime channel: after 2027-01-15).

### E. Not a screen (operations only)

Metric filters `AiErrors` and `GuardrailBlocks` (production, CloudWatch), the trail `unseen-trail`, the Access Analyzer, the weekly ZAP scan (`.github/workflows/zap.yml`) and `tools/ops` backup. Nothing to build.

## 11. Open decisions

1. Should `docs/`, `CLAUDE.md` and `README.md` go back into git? The code refers to ADR-065 to ADR-070, which only the partner's own copy of `docs/DECISIONS.md` holds.
2. Deploy the rebuild to preview: the 5 pending migrations, then both infra stacks with `aws cloudformation deploy`, then `aws amplifygen3 deploy`.
3. The production deploy, with the Standard tier guardrail on production.
4. The alert email, replacing the hand made 20 USD budget with the template budget, and deploying `security.yaml`.

## 12. Changelog

- 2027-01-01: new section NO UI YET for the frontend partner (encoder, SSML, voice tier 2, calm audit, route only endpoints, unlinked pages).

- 2026-12-29 (phase 16, core deepening): neuro audio rules, Document Reader and AI Conductor, math scratchpad, WhatsApp and handwriting ingest, voice brain, AI provider interface (Bedrock only), AWS Playground by Ear (50 services, simulator, levels, mentor, export), live outage drill routes, geometry confidence per category on photo jobs, backup and restore drill scripts, two persona fixes.
- 2026-12-29 (phases 17 and 18): reader, scratchpad, cloud playground and Lights Out pages; voice brain and outage drill wired into Speak and the live class; cloud breathing score and the career track engine; `renderSpec` in the engine.
- 2026-12-30 (phases 20 and 21): reader resume and embedded mode, Conductor cues, /learn focus fix, /demo, README in git.
- 2026-12-29 (phase 15): `x-request-id`, `Server-Timing` and `requestId` on 5xx bodies and on every server log line (`server/log.ts`); deploy package refuses a commit without green CI; cfn-lint in CI; scheduled production check.
- 2026-12-28 (phase 14): Help, Accessibility, Terms, feedback, manifest, sitemap, robots, every page in the menu and by voice.
- 2026-12-28 (phase 13): homework hand in fixed in the engine; live tests for homework, study class tests and Your data; 30 student load test; QR only for an open class; field help by aria-describedby; persona history.
- 2026-12-28 (night): `layerHint` explains the vertex; Urdu layer words use the singular for one; v2 Lab lines added to the Urdu review sheet (319 rows); menu bar browser test fixed; `npm run e2e:live`.
- 2026-12-28 (later): pointer kept for polling students (new migration), `/v2/offline` level tours, lab fixes from the persona simulator, latency targets for `/v2` pages, three persona tasks.
- 2026-12-28: Unseen 2.0 W1 to W5 code: v2 Lab, keys, audio arbiter, layers, sonar, music, textures, chemistry, co-pilot, exporters, tilt, check links, TLX, teacher kit, costs, syllabus, tour, laser pointer with QR, 50 case eval, two RLS checks.
- 2026-12-28: Unseen 2.0 started. Phase 0 deployed the rebuild to preview (6fx4zxm4ep, 5 migrations, both preview stacks). 1.1 scene graph v2, the hero contract, 5.4 Urdu review sheet and 5.3 keep-warm runbook added.
- 2026-12-28: rewritten against the rebuilt code (58c1e46). Earlier entries are in the local backup of 2026-12-28 and on the local branch `backup/pre-partner-main`.
