# Architecture Decision Log

Short records of decisions and why. Newest last. Change a decision by adding a new entry that supersedes the old one.

## ADR-001 Amplify Gen 3 as the core platform
**Decision:** Next.js app on AWS Amplify Gen 3 Basic plan with its Postgres, Better Auth and Data API.
**Why:** Hackathon requirement, $0 per month, preview and production separation built in.

## ADR-002 AppSync Events for live classroom realtime
**Decision:** AWS AppSync Events (managed WebSocket pub/sub). Students subscribe with a read-only API key on an unguessable channel. Only our server publishes, signed with IAM. Postgres snapshot polling is the fallback.
**Why:** Amplify Gen 3 has no WebSockets or realtime. AppSync Events is serverless, costs about $1 per million operations and makes Unseen a clear AWS showcase.
**Alternatives rejected:** Data API polling only (slow, wakes database constantly), API Gateway WebSocket + Lambda (more parts to run).
**Revisit:** Let the teacher's browser publish directly with OIDC tokens to remove one hop.

## ADR-003 Least-privilege role first, then `full` mode
**Decision:** Create our own IAM role for each Amplify environment before creating the app, then use `full` role-permissions mode on that role.
**Why:** AppSync Events and Polly need a `custom` integration, which requires `full` mode. On a CLI-created role that would expose `PowerUserAccess`.

## ADR-004 AI pipeline as short client-driven steps
**Decision:** Extract and verify run as separate idempotent route calls, each under 45 seconds, with state in `ai_jobs`.
**Why:** Server functions stop at 60 seconds and there are no background workers.
**Revisit:** Batch textbook conversion (Phase 2) moves to Step Functions or Lambda Durable Functions.

## ADR-005 Model routing
**Decision:** Qwen3-VL 235B (`qwen.qwen3-vl-235b-a22b`) extracts. Amazon Nova 2 Lite (`us.amazon.nova-2-lite-v1:0`) answers the blind review questions (ADR-014) and will tutor. Both are set by `UNSEEN_MODEL_EXTRACT` and `UNSEEN_MODEL_VERIFY`, so routing changes without a code change.
**Why (measured 2026-12-07 on live Bedrock):** Anthropic models return "use case details have not been submitted" on this account. On a parallel resistor photo, Nova 2 Lite and Nova Pro drew the circuit as series or broke it in 4 of 4 runs. Qwen3-VL got the topology right in 3 of 4 runs (16 to 25 seconds, about $0.005 a diagram) and both Nova models and Qwen read function graphs exactly. The extractor and the reviewer come from different model families, so their mistakes are less correlated.
**Revisit:** When the Anthropic use case form is approved, compare Claude Sonnet 4.6 on the golden set (F21) and switch the variable if it wins.

## ADR-006 Audio first, haptics optional
**Decision:** Every interaction is fully usable with audio alone. Haptics use the Vibration API where present, Gamepad rumble when a controller is connected, and a low-frequency audio pulse otherwise.
**Why:** Laptops and iOS Safari have no Vibration API, and most judges use laptops.

## ADR-007 Static Blindfold Challenge
**Decision:** The challenge ships as static assets with all logic in the browser.
**Why:** The backend can be paused or cold. The first impression must never wait for it.

## ADR-008 Exports generated in the browser
**Decision:** Braille SVG and PDF and STL meshes are built client-side.
**Why:** Zero server cost, works offline, no 60 second limit.

## ADR-009 Speech: screen reader first, Polly for narration
**Decision:** Live readouts go through ARIA live (user's own screen reader) or Web Speech. Polly neural voices narrate tours, cached in S3.
**Why:** Blind users rely on their own screen reader settings. Polly gives consistent narration at near zero cost when cached.
**Known gap:** Polly has no Urdu voice (checked 2026-12-07).
**Implemented (2026-12-08):** `POST /api/tours` narrates only text the server trusts (a preset, a published library diagram, a finished Photo to Tactile job, or a graph it rebuilds from equations), never caller text, so it is not an open text to speech service. Each step is stored at `tours/<sha256 of engine, voice, speed, text>.mp3` in the media bucket and synthesised once. New syntheses share a global daily cap (600); past it, or when Polly is slow, a step has no audio and the browser voice reads it. Speech marks were dropped: the player moves the sound cursor per step instead, which needs no word timing.

## ADR-010 Non-Amplify resources in CloudFormation
**Decision:** S3 bucket, AppSync Events API, IAM role, Scheduler, Lambda pinger and Guardrail live in one CloudFormation stack per environment under `infra/`. The account budget is still set by hand; moving it into the stack is tracked as WA-7 in `docs/WELL_ARCHITECTED.md`.
**Why:** Reproducible, reviewable and needs no extra tooling or bootstrap.

## ADR-011 Next.js app at the repo root, packages as workspaces
**Decision:** The Next.js app and `amplify.jsonc` live at the repository root. Shared logic lives in `packages/*` (npm workspaces) that ship TypeScript source, compiled by Next.js through `transpilePackages`.
**Why:** Amplify Gen 3 runs `npm ci` and the Next.js adapter from the app root. A root app keeps one lock file and one install with no monorepo build tricks. Packages stay UI-agnostic and testable on their own.

## ADR-012 Server data access through db-js, browser access through the Data API
**Decision:** Server code queries Postgres with `pg` through `@aws-amplifygen3/db-js` (`server/db.ts`). Tables that only the server writes get RLS with no policies and no grants for `anon` or `authenticated`. Browser code uses the Data API, where RLS applies.
**Why:** db-js connects as `amplify_admin`, which bypasses RLS, so every server query decides access in code. Server-only tables cannot be reached from the public Data API at all.

## ADR-013 Development runs against cloud environments
**Decision:** No local Docker backend. Iterate on the `preview` environment, release to `production` with a human yes.
**Why:** The user wants live AWS from day one, and the cloud is where the judges will run it.

## ADR-014 Blind review questions instead of "does it match?"
**Decision:** The engine derives factual questions with known answers from an extracted document (how two components connect, how many roots, where a curve turns). The reviewer model sees only the image and the questions, never our answers, and `scoreReview` compares deterministically. A structural mismatch makes the result `low` confidence; any mismatch caps it at `medium`.
**Why:** Asking a reviewer whether a description matches the image was tested and failed: it gave agreement 0 to a correct circuit for harmless naming reasons and missed a parallel circuit drawn as series. Independent answers avoid agreement bias, cost about 1,000 tokens and catch exactly the errors that would mislead a blind student.
**Revisit:** Add question generators for geometry and data charts as those subjects arrive.

## ADR-015 Cached results only when they are trustworthy
**Decision:** A finished job is reused for an identical image (same SHA-256 and same hint) only when its confidence is `high`.
**Why:** Reusing a low-confidence result made a retry return the same wrong circuit. A retry must get a fresh extraction.

## ADR-016 Well-Architected reviews at every milestone
**Decision:** At the end of every major phase and every infrastructure or backend milestone, load the `aws-well-architected-review` skill and run a full review of all six pillars plus the Generative AI Lens. Repeat after fixes until every pillar scores 5 of 5 or each remaining gap has a written reason. Tracked findings and the review log live in [WELL_ARCHITECTED.md](WELL_ARCHITECTED.md).
**Why:** The architecture spans Amplify, Postgres, Bedrock, S3, AppSync Events and scheduled jobs. Small gaps compound, and the judges look for AWS best practice.
**Revisit:** Never. The cadence can change, the rule stays.

## ADR-017 Students are guests; the server grades homework
**Decision:** Students open homework with a six character code and a name, with no account. They never touch the database through the Data API. The server hides the task target (the answer key), grades the submitted answer again and inserts the submission. Teachers have accounts; writing to the library needs a teacher profile, and only a `teacher_verified` diagram can be published (a table check constraint).
**Why:** Accounts are a barrier for blind children on shared school devices, and a score computed in the browser could be forged. Codes skip 0, O, 1 and I so they are unambiguous aloud and in Braille.
**Revisit:** When schools ask for student progress over time, add optional student accounts linked by the teacher.

## ADR-018 Our own UEB and Nemeth translator instead of liblouis (for now)
**Decision:** `@unseen/braille` translates with its own code: uncontracted UEB (grade 1) for words, and Nemeth or UEB technical notation for math, rendered from the parsed expression tree. Nemeth inside UEB text (the key page) is wrapped in the opening and closing Nemeth indicators. Braille is drawn as dots at standard spacing (1.5 mm dots, 2.5 mm within a cell, 6.2 mm cell to cell, 10 mm line to line), never as a font.
**Why:** The liblouis packages on npm (checked 2026-12-08) are GPL-3.0 and built from liblouis 3.2 (2017). Shipping GPL-3.0 code to every browser would put the whole app under GPL-3.0. Our diagrams need a small, well defined part of the codes (labels, numbers and the expression grammar the engine already parses), which is fully testable against known examples. Building the expression tree once also guarantees that the Braille, the print key and the sound describe the same math.
**Limits:** No contracted (grade 2) UEB; only the math our expression grammar can express. A certified transcriber should review the Nemeth rules before classroom use at scale.
**Revisit:** Compile liblouis 3.x (LGPL-2.1, which allows this use) to WebAssembly ourselves when we need contracted Braille, other languages or LaTeX labels.

## ADR-019 Tactile pages are shared by swell paper, embosser and 3D print
**Decision:** `layoutTactile` produces one page in millimetres (lines, dots, filled areas, Braille, optional grey print). SVG, PDF and STL all draw that same page, so every copy matches. Data lines are 1.6 mm and solid, dashed or dotted per curve; axes 1.0 mm; key points are 2.4 mm radius dots; a raised triangle marks the top right corner; long labels become key letters explained on the key page in Braille and print. The STL sits on a 2 mm base: axes 0.8 mm, data lines 1.2 mm (or the element's `relief.heightMm`), key points 1.6 mm, Braille dots 1.6 mm wide and 0.7 mm high with flat tops.
**Why:** Fingers tell features apart by height, width and texture, not colour. One layout keeps the three outputs from drifting apart, and the PDF writer is ours (no dependency) because it only needs paths, circles and plain text.

## ADR-020 AI Tutor: trusted diagrams, ApplyGuardrail on both sides, grounded fallback
**Decision:** `POST /api/tutor` answers questions only about diagrams the server can load itself (`server/sources.ts`: preset, published library diagram, finished photo job, equation). Everything the client sends (question and history) goes through the Bedrock guardrail with `ApplyGuardrail` before any model sees it; masked personal details replace the originals. The answer comes back through one forced tool call (`answer`, optional `focus` landmark id) and is checked again with contextual grounding, using the diagram facts as the grounding source and the question as the query (thresholds 0.5). If it is blocked, the student hears a fallback built only from the diagram's own summary and landmark text, so the reply is always true. The facts include how the app sounds (pitch is height, keys), because answers about listening must be grounded too.
**Why ApplyGuardrail, not `guardrailConfig`:** we need the masked question before the model call, the tool answer checked as plain text, and a grounded fallback instead of a fixed blocked message.
**Model:** Qwen3-VL first, Nova 2 Lite as fallback (`UNSEEN_MODEL_TUTOR`). In a live comparison on 2026-12-08, Nova 2 Lite said the pitch rises toward a parabola's vertex (the guardrail blocked it); Qwen3-VL answered all four test questions correctly.
**Privacy:** the student's words are never stored or logged; guardrail logs carry only policy names and scores.
**Known gap:** contextual grounding cannot tell a reasoned statement ("the pitch falls until the vertex") from an unsupported one, so a few correct answers are replaced by the fallback.

## ADR-021 Voice catalog: Amazon Polly only, organised by language, voice and style
**Decision:** natural narration uses Amazon Polly only (no third party TTS), through one catalog in `@unseen/engine` (`voices.ts`): languages, then voices (gender, accent, age, engines), then speaking styles. English ships first with 22 voices across 8 accents, including child voices and three South Asian voices (Kajal, Kiara, Arjun) that also speak Hindi. A new language is one more entry in `LANGUAGES`.
**Styles:** checked against Polly on 2026-12-08. Generative voices accept SSML prosody rate and volume and breaks, but reject pitch and speaking styles. So a style (Calm, Warm, Energetic, Storyteller, Clear teacher) is pacing: rate, volume and a pause after each sentence. Matthew and Joanna also get the real Polly Newsreader and Conversational styles, which switch them to the neural engine. `resolveVoice` repairs any stale or tampered choice.
**Server:** `server/speech.ts` (was `server/tours.ts`) speaks only text the server trusts: tour steps, a fixed sample sentence per language and guardrail checked tutor answers. Audio is cached in S3 under a hash of engine, voice and the final SSML (`speech/<sha256>.mp3`), so each text in each voice and style is synthesised once. New syntheses count against the global daily cap; on any failure the browser voice speaks.
**Client:** the choice lives in `localStorage` (`app/_preview/voiceSettings.ts`), with a "My own screen reader" option that keeps every word on the student's own reader.
**Why not ElevenLabs:** more expressive and has Urdu, but it adds a vendor, a secret and per character cost outside AWS. Revisit for Urdu.

## ADR-022 Voice control: a local grammar first, then a model that can only pick whitelisted actions
**Decision:** push to talk (a button or the V key) uses the browser's own speech recognition, so no audio leaves the device. `parseVoiceCommand` in `@unseen/engine` maps common phrases without any server call. Only an unmatched phrase goes to `POST /api/voice-intent`, where Nova 2 Lite behind the guardrail must answer through a forced tool that returns one action from a fixed list (open a known page, run a known command, ask the tutor). The browser checks the result again with `isVoiceAction`. The phrase is never stored or logged.
**Why:** a model that can only choose from a whitelist cannot be talked into doing anything new, and most commands never cost a call.

## ADR-023 Data retention and privacy rights
**Decision:** `public.cleanup_expired()` (migration `data_retention`) deletes live classes 2 days after they expire, submissions after 180 days, unfinished Photo to Tactile jobs after 7 days and the rest after 90, and rate limit windows after 30. Uploaded photos expire in S3 after 30 days. Challenge runs carry no name or address and stay. The function is security invoker with execute revoked from every client role; the server runs it on the first two health pings (F23) of each day, together with the tour pre-warm (12 seconds each, picking up where the cache stops), guarded by a `maintenance_daily` counter.
**Rights:** a teacher downloads everything (`GET /api/me`), deletes a student's submissions, a class or the whole account (`DELETE /api/me` with a typed confirmation; owned rows go by `on delete cascade`, photo jobs are deleted first because their key only sets null). Students have no accounts; their teacher deletes for them. The `/privacy` page states all of this in plain English.
**Why the health ping:** the backend runs no cron of its own, and the ping already runs every 12 hours. A third ping the same day does nothing.

## ADR-024 Speech marks next to cached Polly audio
**Decision:** for engines that support speech marks (standard, neural, long-form) `server/speech.ts` makes a second Polly call with `OutputFormat: json` and stores word and sentence marks as `speech/<hash>.marks.json` next to the MP3, with offsets mapped onto the plain text (`parsePollyMarks`). Generative voices have no speech marks (checked in the Polly documentation on 2026-12-09), so the client estimates them (`estimateWordMarks`). Marks are made for tours only, where a highlighted word helps a low vision student follow along.
**Cost:** the marks call is billed like a synthesis but only once per text, voice and style, like the audio itself.

## ADR-025 A hand built curriculum, matched to speech without a model
**Decision:** lessons live in `@unseen/curriculum` as code: 50 topics across grade 9 and 10, grade 11 and 12 and first year university, in math, physics, statistics and computer science. Each topic has objectives, a short study script, an exact Tactile document and 2 or 3 practice tasks graded by the existing `gradeHomework`. Landmarks are computed from the formulas (roots, turning points, intersections, foci), and unit tests check that every landmark on a curve lies on it and that a perfect answer scores 100.
**Matching:** "I want to study grade 11 math hyperbola" is matched by `matchTopics`: content words against titles and aliases, then the level and subject the phrase names break ties. No model is called, so the answer is instant, free and the same every time. The voice grammar takes the matcher as an option (`resolveTopic`), so the engine does not depend on the curriculum. Phrases the grammar misses still reach the voice model, which can only pick a topic id from an enum.
**Why not generate lessons with a model:** a blind student cannot see when a generated diagram is wrong, so a lesson must be right by construction. Generated content stays where a teacher reviews it (Photo to Tactile).
**Grows by:** adding a topic is one object in a level file; tests catch a wrong landmark.

## ADR-026 Mastery in the browser first, study classes on request, hints that never give the answer first
**Decision:** a topic moves through Study, Practice and Master. A practice task counts as mastered at a score of 80 or more on an attempt made without any hint, so a hint teaches but never earns mastery. The rules are pure functions in `@unseen/curriculum` (`stageOf`, `nextStep`), so the browser, the server and the teacher view always agree.
**Where progress lives:** in the student's browser (`localStorage`) by default; nothing leaves the device. A student who joins a teacher's study class (a lasting class with a join code) also sends results to Postgres under a random id and the first name they typed. Joining returns a 32 byte token that only the browser keeps; the table stores its SHA-256 hash. Clients have no insert or update grants on the study tables: the server checks the token, grades the answer with `gradeHomework` and writes the best result itself, so a score cannot be forged. The teacher reads and deletes through RLS; the student can delete themselves with the token. Students not seen for 365 days are deleted by the daily cleanup.
**Hints:** a ladder of three rungs (a nudge, a hint with a region but no values, then a worked step) is built from the topic's own facts by `hintFor`, so it is always right, free and works offline. In practice the AI tutor is told the rung; below rung 3 its answer is checked against the task's spoken answers (`givesAnswerAway`) and, if it gives the answer away, is replaced by the ladder's hint (outcome `withheld`) with no cursor jump. Live on preview (2026-12-09) the model did state the answer at rung 1 and the check replaced it.
**Known gaps:** `hintsUsed` is reported by the browser, and the curriculum API returns each task's target so the browser can grade offline. A student who wants to can therefore look up an answer. This is a low stakes self study record, not an exam; homework (F14) keeps its answer key on the server.
**Why not accounts for students:** a blind student should start learning in one step, and a school should not have to manage student logins. A first name and a code are enough for a teacher to help.


## ADR-027 Deterministic repair before verification, measured by a golden set
**Decision:** every Photo to Tactile document goes through `processTactileDoc` (engine) before anyone hears it: deterministic repair, then verification, exact function landmarks and the circuit solution. Repair fixes what a vision model gets slightly wrong but a rule can get exactly right. In circuits it merges nodes that sit on top of each other, drops wires that go nowhere, drops lonely nodes and reads a missing value ("4.7 kΩ") from the label. In geometry it closes outlines, snaps to a grid when most points sit on one, snaps near axis sides, and snaps near parallel sides, near right corners and near equal sides to the exact shape, then rewrites the corner landmarks from the shape. Tolerances are small (3 degrees, 1.5 percent of the span), so repair can only finish a shape the model already saw, never invent one.
**Visible to teachers:** each kind of fix is a `repair.*` pass check in the report. Nothing is hidden, and the original model answer is still in the job's history.
**Measured, not assumed:** `tools/eval` holds 15 drawn images (6 circuits, 6 shapes, 2 graphs and one prompt injection) with exact expectations. `npm run eval` calls the real models with the developer's own credentials, caches each model answer and scores it twice, without and with repair, with the same `processTactileDoc` the live route uses, so the eval and production cannot drift apart. Every model or prompt change is re-scored the same way (WA-9).
**Why not ask the model again:** a second call costs money and time, and is not more exact. A right angle is a rule, not an opinion.
**Known gap:** the images are drawn by a script, so they are cleaner than a phone photo of a worksheet. Real photos join the set as teachers allow it.

## ADR-028 One personal assistant in front of every feature
**Decision (user, 2026-12-10):** the product had grown too complex. A student should not need to learn feature names or menus. `POST /api/assistant` is one entry point: the student says what they want, and the assistant runs the right existing feature and answers in plain spoken words.
**How:** the free voice grammar runs first, so simple commands need no model. Otherwise Nova 2 Lite picks one action from the existing voice whitelist (ADR-022). A question about the open diagram goes to the grounded tutor (F15), which answers only from the diagram's checked facts and is checked again by the guardrail. The tool list lives in one file (`packages/engine/src/assistant.ts`).
**Rule for growth:** a new feature reaches students as a new assistant tool with its action, never as a new screen.
**Why not a general chat bot:** a free chat model can invent numbers and pages. Here the model only chooses from a fixed list, numbers come from the engine or the checked facts, and the browser runs only whitelisted actions.
**Known gaps:** every question costs one model call before the tutor (about 1 to 3 seconds). The tool choice is not yet measured; a test set of sample sentences is the next step.

**Measured (2026-12-10):** the assistant test set (`tools/eval/assistant/sentences.json`, 100 sentences) picks the right tool for 100 of 100 with Nova 2 Lite; 69 need no model at all. p95 latency of a model turn is about 2.9 seconds. The prompt was tuned on this set, so real students will score lower; new sentences that fail are added to the set.

## ADR-029 Ask the diagram: exact answers computed by the engine
**Decision (2026-12-10):** a question about the open diagram that has an exact answer (the slope at a point, the roots, the vertex, the value at x, where two curves meet, the current through R2, the power used, the voltage across a part, an angle, a side, the area or the perimeter) is answered by the engine, not by a model. `answerExactly(doc, question, { params, cursor })` in `packages/engine/src/askdiagram.ts` reads the question with simple patterns, computes the answer with the function sampler, the circuit solver or the polygon measures, and returns a spoken sentence and a point to move the cursor to.
**Order:** the assistant tries it on the student's own words first, so these questions cost nothing and need no model. When the model rewrites a question for the tutor, the rewritten question is tried again. Only a question the engine cannot compute goes to the grounded tutor.
**Why:** a wrong number is worse than no answer. The engine cannot invent a number, and it is free and instant.
**Rule:** when the engine is not sure what is asked (for example "what is the current" in a circuit with several parts and no part named), it returns nothing and the tutor answers. It never guesses.

## ADR-030 The assistant remembers in the browser, and changes the voice by voice
**Decision (2026-12-10):** the assistant remembers the student's recent lessons (at most 5 topic ids) in the student's own browser (`localStorage`, key `unseen.memory`). Each assistant request may carry a copy. "Continue where I left off" reopens the newest lesson and "what was I studying" names the last three, with no model. "Speak slower", "speak faster", "normal speed", "use a male voice" and "use a female voice" are a new whitelisted action, `setVoice`, which changes the voice settings in the browser.
**Why in the browser:** no account is needed, nothing about the student is stored on the server, and the memory is gone when the student clears the browser. The server checks every id against the curriculum and never stores the memory.
**Why a whitelisted action:** a phrase still cannot do more than the settings page can. A gender change keeps the language and, when it can, the accent and style.
**Not done:** the level and practice progress are not sent yet; the curriculum progress store (F40) already keeps them in the same browser.

## ADR-031 A traced graph becomes its exact equation when the points fit closely
**Decision (2026-12-10):** when a photo of a graph has no printed equation, the model traces the curve as points. Repair now fits those points to a line, a parabola, an exponential (`a*b^x + c` with a common base) and a sine wave, in that order, with least squares, then snaps each number to a simple value (a whole number, a half, a quarter, a fifth or a tenth). The simplest family whose snapped equation stays within 2.5 percent of the curve's height on average, and 8 percent at every point, replaces the curve with a `function` element. The report gets a `repair.curve.<id>` check.
**Why:** a wobbly trace gives wobbly roots and turning points. An exact equation lets the engine compute them, the same as for a printed equation.
**Why it is safe:** the snapped equation is checked against every traced point, a curve with fewer than 8 points or with two points at the same x is left alone, and a curve that fits nothing closely stays a curve. A sine wave needs at least three quarters of a period, so a parabola is not mistaken for one.
**Measured:** the golden set is unchanged (14 of 15 after repair), because its three graphs print their equations. The unit tests trace lines, parabolas, exponentials and sine waves with a 1 percent wobble and check that a cubic, a noisy trace and a circle are left alone. A golden case with an unlabelled graph is still to add.

## ADR-032 Draw by ear: the student describes a diagram and the engine builds it exactly
**Decision (2026-12-10):** a student can make a diagram by saying it. "Plot y equals x squared minus 4", "build a circuit with a 9 volt battery and 100 and 200 ohm resistors in parallel" and "draw a triangle with sides 3, 4 and 5" become a new whitelisted voice action, `build`, with a small spec (a function, a series or parallel circuit, or a triangle). `buildDoc(spec)` in `packages/engine/src/build.ts` turns the spec into a Tactile document with computed key points (roots and turning points, every current and voltage, angles and area), says what it built, and Explore opens it.
**Why no model:** the phrase is read by a fixed grammar and the diagram is computed, so it is free, instant, works with the AI budget used up and cannot invent a value. A description that cannot exist (sides 1, 2 and 10) is explained, never drawn.
**Why a spec and not a document in the action:** the action stays small and checkable (`isBuildSpec` limits size: at most 6 resistors, 1000 volts, a 120 character equation). The browser and the server build the same document from the same spec.
**Measured:** the assistant test set has 6 build sentences (106 in all); every one is routed by the grammar and its spoken reply carries the computed facts (for example "300 ohms" and "30 milliamps").
**Not done:** the model does not make build actions yet, so a free form description the grammar misses gets the usual reply. Other shapes (rectangles, circles, mixed circuits) come later as new spec kinds.

## ADR-033 A personal sound profile, changed by voice
**Decision (2026-12-10):** each student can set how diagrams sound: the pitch (low, normal or high around the middle of the graph), the pitch range (one, two or three octaves from bottom to top), left and right (full stereo, gentle stereo or mono) and how fast whole curves are played (slow, normal or fast). `packages/engine/src/soundprofile.ts` turns the profile into the existing `SonifyConfig`; the default profile gives exactly the old sound. It is kept in the student's own browser (`localStorage`, key `unseen.sound`), set on the Voice page or by voice: "lower the pitch", "the sound is too high", "mono", "I can only hear with one ear", "play the curves slower", "reset the sound". These are a new whitelisted action, `setSound`, that the grammar and the model can both choose. A change applies at once in Explore and in a live class.
**Why:** hearing differs. Some students hear low notes better, a wide range tires some, a student with hearing in one ear loses everything stereo carries, and new learners need curves played slowly.
**Rule:** a profile changes how a diagram sounds, never what it says. In mono, left and right are not heard as direction, so the confirmation tells the student to say "where am I" to hear the position, and every position is still spoken.
**Measured:** the assistant test set has 110 sentences; with the 4 new sound sentences all 110 pick the right tool on Nova 2 Lite, and 78 need no model.

## ADR-034 Accessible tests in study classes
**Decision (2026-12-10):** a teacher can build a short timed test for a study class from curriculum practice tasks (1 to 20 tasks, 1 to 180 minutes). Every student gets an extra time share on top (50 percent by default, up to 200), because extra time is the most common exam accommodation for blind students and a teacher should not have to ask for it per student. The server fixes the deadline when the student starts, grades each answer with the engine and refuses answers more than 30 seconds after the deadline. Scores are not told during the test, only when the student hands in. A task can be answered again until the deadline; the last answer counts, as on paper. There are no hints in a test.
**Why:** exams are where blind students are hurt most: printed diagrams, a reader who reads too fast, no extra time. Here the diagram is heard, the time is spoken and the grading is the same engine as practice, so a test measures the maths and not the access.
**Data:** three tables (`study_tests`, `study_test_attempts`, `study_test_answers`) with RLS. The class's teacher reads, closes and deletes; clients cannot insert or update attempts or answers, so a score cannot be forged (checked live: a direct insert by the teacher is refused with 403). Attempts and answers leave with the student and with the class, and are in the teacher's data export.
**Not yet:** a test page in the UI (the frontend team owns it) and starting a test by voice through the assistant.

## ADR-035 Tactile JSON as an open standard, and a "hear this diagram" embed
**Decision (2026-12-10):** the Tactile JSON v1 JSON Schema is served at `/schema/tactile-v1.json` for any origin, under the MIT licence. A new page, `/embed`, plays one diagram and may be framed by any website; every other page still refuses framing. The diagram travels in the link: a built in example or curriculum topic by id, any other diagram as base64url JSON in the URL fragment.
**Why:** a blind student meets most diagrams outside Unseen, in a teacher's blog, a school portal or an online textbook. If those pages can carry a frame that plays the diagram, accessibility spreads without each site building it. Putting the diagram in the fragment means the server never receives it: nothing to store, moderate or delete, and no account.
**Safety:** the embed page calls no API, has no forms (`form-action 'none'`), no camera or microphone, and sends no referrer. Its input is validated by the schema like any model output, and links over 60,000 characters are refused. Framing is limited to `/embed` by the header rules in `next.config.ts` (checked: a page on another origin can frame `/embed` but not `/reference/explore`).
**Not yet:** a script tag that turns `<img>` diagrams on a page into players, and an oEmbed endpoint.

## ADR-036 Hearing a 3D surface
**Decision (2026-12-10):** a surface z = f(x, y) is explored as a grid (21 by 21 by default, odd so the middle is a grid point) on its own page, `/reference/surface`. The arrow keys walk it: left and right change x, up and down change y, and height is pitch on the student's own sound profile. R and C play the current row or column as a sweep, Enter says the height and which way is uphill, H and L jump to the highest and lowest points. The engine finds the shape (flat, a tilted plane, a bowl, a dome, a saddle, hills and valleys, or a slope) from a plane fit and the interior peaks, pits and saddles of the grid, never by asking a model.
**Why:** multivariable calculus, contour maps and physics fields are where blind students hit a wall: a 3D plot is the most visual diagram there is. Walking it as a landscape with pitch for height turns it into something to explore, and the uphill direction gives the gradient in plain words.
**Not in the schema yet:** Tactile JSON v1 stays two dimensional. A surface element (with relief export as a height map STL) would be a v2 change and waits for real use.

## ADR-037 A whole textbook page as one audio lesson
**Decision (2026-12-10):** a photo of a whole page is read by one vision call (`POST /api/ai/page`, Qwen3-VL then Nova 2 Lite, `maxTokens` 4000, forced tool `submit_page`) into blocks in reading order: headings, paragraphs, equations in ASCII and diagrams described with where they are on the page. The answer must pass the `PageReading` zod schema, then every line goes through the same two layer injection defence as diagram text (WA-2): the deterministic filter drops a block, and a guardrail block refuses the page. `buildPageLesson` (in `@unseen/curriculum`, no AI) turns it into steps, speaks equations in words, keeps at most four diagrams and adds the first practice question of the closest curriculum topic. Each diagram is converted only when the student asks, as a normal Photo to Tactile job on the same image with a hint naming that diagram, so it keeps the schema, the verifier, the second model check and the confidence level.
**Why:** a real homework page is text, equations and two or three figures together. Cutting the photo into pieces in the browser would need layout detection; pointing the existing job at one figure with a hint reuses everything already verified and keeps each call well under 60 seconds. The closing question comes from the curriculum, never from the model, so it is always correct and graded by the engine.
**Not stored:** the page reading goes back to the browser and is never saved; it counts as one AI job against the daily limit and the budget.

## ADR-038 Offline mode
**Decision (2026-12-10):** a small hand written service worker (`public/sw.js`, no plugin) keeps the engine side of Unseen working with no connection. On install it saves the home page, the reference index, Explore, Equation, Surfaces, the Blindfold Challenge, Voice settings and an `/offline` page, with the hashed scripts and styles each one needs. Pages are network first and fall back to the saved copy; a page never saved shows `/offline`, which lists what still works. Hashed static files are cache first (at most 400 kept). `/api` is never cached. Equation to Tactile builds the diagram in the browser when offline, because the engine is the same code. A notice in the status region says when the connection drops and returns. The worker registers only in production builds.
**Why:** many blind students in Pakistan and elsewhere study on unreliable or paid mobile data. Everything that needs no AI (the curriculum, practice grading, equations, surfaces, the challenge) is already deterministic browser code, so it should not stop when the signal does.
**Not offline:** Photo to Tactile, the page lesson, the tutor, natural voices, live classes, homework and the library need the server. The browser voice and screen readers work offline.

## ADR-039 Urdu speech
**Decision (2026-12-10):** a student can choose Urdu as the spoken language on the Voice page or by saying "speak Urdu" (and "speak English" to go back). `toUrdu` in `packages/engine/src/urdu.ts` rewrites the engine's own English templates (positions, key points, modes, the diagram range, voice replies) into Urdu script and swaps the math words it knows. It is a fixed table, not a model, so it is exact, free and works offline. Digits stay digits, because Urdu voices read them as Urdu numbers. Titles, labels and text written by teachers or read from photos stay as written.
`SpeechBridge` reads the choice from this browser and writes the Urdu text into the live regions with `lang="ur"`, so NVDA, TalkBack and other screen readers speak it in Urdu. In voice mode it uses an installed Urdu voice (Edge and Android have one). When the device has none, the browser voice keeps English, because an English voice cannot read Urdu script, and the app says so. Amazon Polly has no Urdu voice, so choosing Urdu sets the narrator to the student's own voice.
**Why:** many blind students in Pakistan are taught STEM in English but think and talk in Urdu. Hearing "راس، 2، منفی 1 پر" for a vertex removes one layer of translation while the English technical words they meet in exams stay.
**Not yet:** Urdu voice commands (the grammar is English plus "urdu mein bolo"), Urdu tutor answers and Urdu lesson text. A native speaker should review the phrase table before launch.

## ADR-040 Refreshable Braille displays
**Decision (2026-12-10):** Explore shows the traced curve as one line of 8-dot Unicode Braille under the heading "Braille line" (`brailleGraph` in `packages/braille/src/graph.ts`, samples from `Explorer.sampleCurve`). Each cell is 2 columns by 4 rows, so a 40 cell display shows 80 points across and 4 heights; the cursor column is filled top to bottom. The student picks the number of cells on their display (14, 20, 32, 40 or 80, kept in this browser). The line redraws when the cursor or a parameter moves. It is not a live region, so speech users never hear it. Everything spoken already reaches a Braille display through the screen reader, as before.
**Why:** a refreshable display is the one tactile device many blind students already own. Unicode Braille passes through NVDA, JAWS, VoiceOver and TalkBack dot for dot, so the shape of a curve can be felt with no driver, no plugin and no new hardware. Sound gives detail at one point; the Braille line gives the whole shape at once.
**Not yet:** panning or zooming the line, more than one row of cells and two curves on one line.

## ADR-041 LTI 1.3 launch
**Decision (2026-12-10):** Unseen supports the core LTI 1.3 resource link launch: `GET` or `POST /api/lti/login` (third party initiated OIDC login) and `POST /api/lti/launch` (the signed `id_token`). Platforms are registered in the `LTI_PLATFORMS` variable as a JSON array of issuer, client id, authorization endpoint, keyset URL and optional deployment ids. State and nonce live in a 10 minute `HttpOnly; Secure; SameSite=None` cookie scoped to `/api/lti` and cleared after one use. The token is verified with `jose` (RS256, issuer, audience, expiry, nonce, version, message type, deployment). The student is redirected to the target link URI only when it is a page on this site. Nothing from the token is stored or logged. Setup steps are in `docs/LTI.md`.
**Why:** schools already run a course platform; a one click lesson link there is the cheapest way into a classroom. Unseen needs no student account, so the launch only has to prove the link came from a registered course. Keeping the platform list in a variable avoids a new table and an admin screen.
**Not yet:** deep linking, grade passback (AGS), names and roles (NRPS), dynamic registration and launches inside a frame (use "New window").

## ADR-042 The flagship 3D site: one shared stage, the DOM carries everything
**Decision (2026-12-13):** The external UI teammate left; the core team now builds the flagship site in `app/(site)/`, `components/`, `scenes/`, `shaders/` and `styles/`. Its foundation:
- **One WebGL canvas** for the whole site (`components/stage/Stage.tsx`, React Three Fiber 9 and drei 10), fixed behind the page, `aria-hidden`, never focusable and never clickable. Each 3D picture is a `StageView`: a normal DOM box the canvas draws into (drei `View`), so pages keep their own reading order. Three.js loads after the first paint, when the browser is idle.
- **Quality tiers** (`components/stage/quality.ts`): 0 is a still picture (no WebGL, Save Data or a lost GPU context), 1 is phones and small machines, 2 is the full stage. A lower tier changes only what sighted visitors see.
- **One motion clock** (`components/motion/Motion.tsx`): Lenis smooth scrolling driven by the GSAP ticker (ScrollTrigger was dropped in ADR-045; stations follow an IntersectionObserver). With `prefers-reduced-motion` there is no Lenis, GSAP finishes instantly, the canvas draws only on demand and the touch light jumps instead of gliding. Keyboard scrolling and anchor jumps stay native so focus moves with the reader.
- **The engine stays the source of truth.** Scenes only read engine events (`cursor`, `tone`); every fact is in the page text and the engine's live regions.
- **The touch light** (`shaders/touchLight.ts`, `scenes/world/TouchLightPlate.tsx`): the relief plate is the very STL a student prints (`pageToStl`, read back with `readBinaryStl`), lit like raised paper in a dark room, and a warm light follows the sound cursor the way a fingertip follows a tactile line. `layoutTactile` now returns the plot rectangle and `pointOnPage` maps a diagram point onto the page.
- No drei helper that downloads from a CDN (environment maps, Draco), so the CSP stays as it is.
- Browser tests: `npm run e2e` (Playwright with Edge and axe) checks the stage is hidden, the lab works by keyboard in both motion modes and the skip links come first.

**Why:** judges and sighted teachers need a striking site, blind students need nothing to get in their way. A single decorative canvas behind a fully semantic page gives both, and mirroring the sound cursor with light makes the 3D carry meaning instead of decoration.
**Next:** M2 hero world and stations, M3 the plate and an audio visualizer in Explore and Challenge, M4 polish, sound design and a Lighthouse and accessibility audit.

## ADR-043 The home page is a tactile STEM world, and the station list is the page
**Decision (2026-12-13):** `/` is now the flagship home page (`app/(site)/page.tsx`); the old preview landing is gone. It has three parts:
- **Five stations** (`scenes/world/stations.ts`): hear a graph, walk a circuit, print and touch the relief, feel it on a Braille display, learn together. Each is a list item with a heading, plain text and a link to the real feature. A sticky 3D world (`scenes/world/World.tsx`) beside the list (above it on phones) follows along: the station nearest the middle of the screen, or the one holding keyboard focus, is where the camera flies. With reduced motion the camera cuts and every station shows one still, meaningful frame.
- **The 3D is built from the product itself:** the curve and the Braille cells come from `Explorer.sampleCurve` and `brailleGraph`, the circuit from the series circuit preset, the relief plate from `pageToStl`, so the world cannot drift from what Unseen really does. The table is a dark field of raised dots (`shaders/dotField.ts`).
- **"Hear it in 60 seconds"** (`components/tour/JudgeTour.tsx`), with no account: play the parabola as one sweep with a spoken introduction, open the blindfold challenge, and download the 3D printable relief (STL) made in the browser.

Text that can cross the 3D has its own dark backing, because the shared canvas sits behind the page. The camera steps back for tall, narrow views so a station never leaves the frame.
**Why:** judges should hear, see and hold the product within a minute, and a screen reader user should get the same story as a plain list of five headings with no 3D in the way.

## ADR-044 Explore and the challenge show the relief plate, with the sound made visible
**Decision (2026-12-13):** `DiagramStage` (`components/stage/DiagramStage.tsx`) replaces the flat drawing on Explore and in the challenge reveal. It shows any Tactile document as its printable relief plate (`DiagramScene`, rebuilt at low priority when a live parameter moves), lit by the touch light at the sound cursor. The tone is drawn too: a blue ring that widens with loudness and a column whose height is the pitch (110 to 1760 Hz); pan is the cursor's place from left to right. After a challenge the searched path is a dashed pink line and two markers stand at the target (green) and at the guess (orange). Points outside a diagram's range stay on the edge of the plot. With no WebGL the old 2D drawing (`DiagramCanvas`) is the fallback.

The reference pages now sit inside the shared stage (`app/reference/layout.tsx`), without smooth scrolling. The blindfold layer sits above everything, the site header included, and no 3D view exists while the challenge runs.
**Why:** a sighted teacher or judge should see exactly what the student hears, in the same place on the same plate the student would touch. The blindfold rule (a truly black screen) is unchanged and now tested.

## ADR-045 Flagship site polish: load 3D late, world sound, contrast modes and an accessibility suite
**Decision (2026-12-13):**
- **3D loads late.** Every scene, drei's `View` and Three.js are dynamic imports. The shared canvas mounts only once a `StageView` comes within half a screen of view, and on tier 1 (phones and small machines) only after the first scroll, tap or key press. Until then each box shows its still picture (`PlateFallback`, the tactile page as SVG), which is in the server HTML. GSAP ScrollTrigger is no longer loaded.
- **No layout shift from the voice button.** Its place is held, hidden, until the browser has been checked for speech recognition.
- **World sound** (`components/sound/WorldSound.tsx`): a toggle on the home page, off by default. When on, each station change plays the product's own "element" earcon, panned from left (first station) to right (last).
- **Contrast.** `prefers-contrast: more` gives solid text backings, lighter muted text and underlined links. Forced colours (Windows high contrast) put the stage on tier 0, so the still picture is used and outlined.
- **Accessibility suite.** `tests/e2e/a11y.spec.ts` runs axe on all 15 pages (the two that need the backend run only against a deployed environment), plus forced colours, world sound and the header shift.

**Measured** (Lighthouse 12, mobile emulation, local production build): home performance 58 to 88, total blocking time 1330 ms to 290 ms, LCP 4.6 s to 3.0 s, page weight 724 KB to about 460 KB; accessibility and SEO 100, best practices 96 (one console CSP report). Explore 63 to 79, the world page 71 to 84.
**Why:** a judge on a mid-range phone should get a usable, readable page at once; the 3D is a reward, never a wait. Sound stays opt in so a screen reader is never talked over.

## ADR-046 Flagship 3D craft, step 2A: studio lighting and physically based tactile materials
**Decision (2026-12-13):** the flagship scenes stand on an obsidian stage (`#06070a`) and are lit by a baked studio environment (`scenes/studio/StudioRig.tsx`): drei `Environment` with `Lightformer` strips (an overhead soft box, a warm amber `#f59e0b` key rim, a cool cyan `#38bdf8` fill rim, a low amber horizon line and a faint front card), baked once at 256 px, plus one soft directional light. Flat ambient fill is gone. Surfaces are physically based (`scenes/studio/materials.ts`): matte ivory ceramic for everything a student touches, satin anodized metal plinths with bevelled `RoundedBox` edges, brushed metal circuit nodes. A small noise injected with `onBeforeCompile` varies roughness so highlights break up, with no UVs needed. The relief plate is now the same ceramic, with the touch light injected into its shader (`shaders/touchLight.ts`), so studio light and touch light share one surface. The reference pages get the same rig on their own background.

Also fixed: since ADR-044 split the stage CSS, `.stage-view` overrode the home stage's `position: sticky`, so the 3D scrolled away from the stations; the rule now uses a doubled class.
**Why:** the 3D read as flat primitives. Studio strips and real materials are what make a surface read as an object, at the cost of one small cube map. The patterns (Lightformer strip rigs, shader injection) were studied in public portfolio repos; no code was copied.

## ADR-047 Flagship 3D craft, step 2B: acoustic shaders on the relief plate and the sound ring
**Decision (2026-12-13):** the plate's injected shader (`shaders/touchLight.ts`) now shows the sound itself:
- **Interfering ripples.** Waves spread from the cursor and from a second source that trails it (damped slowly), so they add and cancel while the cursor moves and settle into one clean set of rings when it rests. Wavelength and speed follow the pitch, brightness the loudness, and colour moves from amber (low) to cyan (high). Crests light up and troughs shade the ceramic slightly, so the pattern reads on a bright surface.
- **Fresnel rim.** Steep walls of raised lines glow cyan at grazing angles, strongest near the cursor and on steep parts of the curve.
- **Micro displacement.** Raised features lift by a fraction of a millimetre with the waves, scaled by loudness and slope.

Pitch comes from the explorer's tone (`pitchOf`, 110 Hz to 1760 Hz) or, with no tone, from the cursor's height; slope from the cursor's movement in the plot's own proportions (`scenes/world/acoustics.ts`, unit tested). The sound ring is now a shader disc (`shaders/acousticRing.ts`) with rings travelling outward, drawn additively. With reduced motion time is frozen: the rings and ripples hold still. The plate camera (`scenes/world/PlateCamera.tsx`) is shared, so the /world plate also steps back on phones.
**Why:** the student hears pitch and slope; now a sighted teacher sees them in the same place, as waves on the very plate the student would print.

## ADR-048 Flagship 3D craft, step 2C: post-processing per view, top tier only
**Decision (2026-12-14):** on quality tier 2 only, each stage view gets its own `postprocessing` composer (`components/stage/ViewEffects.tsx`, a lazy chunk): a render pass, then one effect pass with mipmap bloom (threshold 0.82, so only emissive pulses, ripples and rims bloom), a custom grade and a faint film grain. The composer renders into the view's own rectangle of the shared canvas (viewport and scissor from the view's box), and the plain drei `View` render for that view is switched off once the composer has drawn its first frame. Render targets are not tone mapped by three, so the grade applies an ACES fit itself while leaving near black untouched, and fades the edges toward the scene's background colour instead of a vignette, so the box edges meet the page with no visible seam. Tiers 0 and 1 (phones, low memory, reduced data) never load the chunk.
**Why:** bloom is what makes the acoustic light read as light. A per view composer keeps one canvas and one context; a dark vignette was tried and left darker squares against the page, so it was replaced by the fade.

## ADR-049 Flagship 3D craft, step 2D: a camera rail driven by scroll
**Decision (2026-12-14):** the home camera flies along two centripetal `CatmullRomCurve3` rails (positions and targets) through a low three quarter hero view and the five station poses. Scroll progress is read from the centres of the hero and of each station section against the middle of the screen (`scrollProgress` and `railT` in `scenes/world/stations.ts`, unit tested): -1 over the hero, then 0 to 4 with fractions between. The camera follows it with a damped spring. On fine pointers a damped pointer parallax and a slow idle drift add life, and the field of view narrows slightly on a station and widens between them. Tall views step back so a station stays in frame. With reduced motion the camera cuts straight to the active station, with no parallax, drift or lens change, and the canvas draws one frame per change. The active station (lit, and named in the HUD) is still the one nearest the middle, or the one holding keyboard focus; the 60 second tour still points the camera at its station. The gsap tween is gone from the world scene.
**Why:** a camera that moves with the reader's own scroll ties the text and the 3D together, which a timed tween between stations could not.

## ADR-050 Flagship site, editorial HUD and layout
**Decision (2026-12-14):** the flagship pages get an editorial system (`styles/world.css`):
- **Type.** Self hosted Space Grotesk (display and text) and JetBrains Mono (labels and numbers) through `@fontsource-variable`; no third party font requests.
- **Layout.** The hero now sits beside the sticky 3D stage, so the world is visible from the first paint on desktop, and the stations scroll in the same column. Stations are numbered (`01 / 05`) with 1px hairlines instead of rounded cards; on phones, where text crosses the 3D, they keep a solid backing. The tour is three numbered columns divided by hairlines, the header is a sticky frosted bar on desktop (solid on phones, which is cheaper), and every page ends in a footer with the wordmark and the main links. Headlines rise into place line by line once, never with reduced motion.
- **HUD** (`components/hud/StageHud.tsx`): corner marks, the current chapter, a station index and live telemetry from the walking cursor or the explorer (frequency in Hz with a pitch meter, x, y and slope). It is `aria-hidden`: the numbers change several times a second and every fact is already in the page text and the live regions. Values are written straight into the DOM, so React never re-renders for them. Forced colours hide it.
- **Magnetic hover** (`components/motion/Magnetic.tsx`): buttons and links marked `data-magnetic` lean up to 8 px toward the pointer, only with a hover pointer and without reduced motion; their hit area never moves.

Also: the /world keyboard area now takes focus from an effect once it exists, instead of on the next animation frame, which could be late on a loaded machine.
**Measured** (Lighthouse, mobile emulation, local production build): home performance 79 to 91 depending on machine load (the unchanged explore page moved by the same margin between runs), accessibility 100, best practices 96. Every page passes axe in the e2e suite.
**Why:** the 3D was strong but the page around it looked like a default template. The HUD shows a sighted teacher what the student is hearing, without adding noise for a screen reader.

## ADR-051 Learn: the curriculum, study classes and accessible tests in the UI
**Decision (2026-12-15):** the curriculum (F39), study and practice (F40) and accessible tests (F47) had their engine and routes but no pages; they now have them, in the flagship site:
- **`/learn`** lists all 50 topics by level and subject with this browser's stage for each (not started, studied, practising, mastered), a search that understands phrases such as "grade 11 hyperbola" (`matchTopics`) and a "continue where you left off" link.
- **`/learn/<topic>`** (static, one page per topic): the objectives, the study script (on screen, or read aloud with the browser voice, which marks it studied), the topic's diagram as the 3D printable relief plate with the HUD, and the practice tasks. A task is worked in the same keyboard area as homework (`components/learn/TaskRunner.tsx`): arrow keys, M, C, U, H, Control Enter to submit, Escape to stop. The engine grades it in the browser, so practice works offline; a student in a study class also sends it to the server, which grades it again and keeps the best for the teacher. Hints climb the three rung ladder (`hintFor`) and are counted, because only an attempt without hints counts toward mastery.
- **`/learn/class`**: join with the class code and a first name (the token stays in localStorage), see the class's tests and your topics as the teacher sees them, and leave, which deletes your name and results at once (a two step button, no browser dialog).
- **`/learn/class/test/<id>`**: the time starts only on Start; the server fixes the deadline with the extra time share. The clock is on screen, I (unused by the engine, so it works inside a task too) or a button says the time left and how many tasks are answered, and the time is announced at 10, 5 and 1 minutes. No hints; answers can be changed until the deadline; the result is shown and spoken on hand in or when time is up.
- **Teacher page**: a new "Study classes and tests" section (`components/learn/StudyClassesPanel.tsx`) creates classes, shows where the class needs help and each student's mastery, removes students, and builds tests from practice tasks (topic picker, up to 20 tasks, minutes and extra time with the total shown), then shows each student's status and score.
- **Voice**: "study hyperbola" now opens `/learn/<id>`; new routes "learn" (curriculum, lessons, topics) and "my class" (my tests, exams). The route matcher tries the whole phrase before dropping "my", so "my class" is not the live class.
- **Speed**: loading `@unseen/curriculum` builds and validates all 50 exact diagrams (about 2 seconds of main thread on a slow machine). The pages are therefore built on the server: `/learn` gets the tree as props and `/learn/<topic>` gets only its own topic and neighbours. The browser imports the light subpaths `@unseen/curriculum/mastery`, `/hints` and `/types`, and loads the full package only on the first search or the first voice command. Blocking time on `/learn` fell from about 6.8 to 2.3 seconds in the local measurement.

**Why:** the curriculum, mastery and accessible exams are the product's deepest value for a blind student and they were reachable only by voice. A page per topic also gives every diagram its own printable plate on screen.

## ADR-052 Walk mode: trees, graphs and flowcharts node by node
**Decision (2026-12-15):** the Explorer has a third mode, walk (F19), next to trace and free. It is on whenever a diagram has two or more nodes, and it is the starting mode for a diagram of nodes and edges with no curve (trees, graphs, flowcharts, circuits).
- At a node the student hears what it is and the ways on. Left and Right choose a way ("2 of 3: to C, yes"), Down follows it, Up goes back (in a tree, to the parent; elsewhere, back along the path taken), Home returns to the root or Start, End reads the whole structure, W says where you are and the selected way. T switches trace, free and walk in turn; "walk mode" works by voice.
- In a tree the student hears the role, the level, "child 2 of 3 of B" and the children. In a graph the student hears the ways on with edge labels (weights, "yes" and "no"), then the arrows coming in. A node with no edges yet (a connect task) offers the other nodes, nearest first.
- The walk is a pure class, `GraphWalk` in `@unseen/engine`; the Explorer moves its cursor to the node, so sound, haptics, the Braille line, the 3D plate and graded tasks (find, mark, connect) all keep working unchanged.
- Flowcharts are built with `docFromFlowchart` from steps (start, end, process, decision, input or output) and links. The layout is computed by breadth first levels with columns wider than rows, so an arrow looping back reads as a triangle. `flowchartProblems` refuses a chart without one start, an end, labelled decision branches or a path to every step.
- Tactile pages and the plate draw no axes for diagrams made only of nodes, edges and labels, as for circuits: their positions carry no values.
- Photo extraction: the prompt now tells the model how to read trees, graphs and flowcharts (nodes with their printed text, arrows as directed edges with "yes", "no" or weights as the value), so a photographed flowchart can be walked too.
- New content: presets "Flowchart: count down" and "Graph: roads between five towns"; curriculum topics `g9-cs-flowcharts`, `g10-cs-flowchart-loops` and `g11-cs-graph-traversal` (53 topics).

**Why:** a sighted student scans a tree or a flowchart; moving a sound cursor across empty space to find boxes is slow and tells a blind student little about the structure. Screen reader users already know tree views, so the same keys move them through the structure, and every node is exactly one key press from its neighbours.

## ADR-053 Science: molecules, cross sections and contour maps
**Decision (2026-12-15):** chemistry, biology and geography (F31) are built like the rest, from exact rules in `@unseen/engine` (`science.ts`), never from a model:
- **Molecules** (`docFromMolecule`): atoms at their places in a structural drawing and bonds of order 1 to 3. The builder refuses an atom with the wrong number of bonds, computes the formula in Hill order, the molar mass and, for each atom, the 3D shape around it from bonding pairs and lone pairs (VSEPR: linear, trigonal planar, bent, tetrahedral, trigonal pyramidal, with the bond angle). A molecule is walked atom by atom (ADR-052): "Carbon. 2 ways on: to Oxygen 1, double bond". The 3D shape is given in words, because the flat drawing cannot carry it and a 3D print of a single molecule adds little that the words do not.
- **Cross sections** (`docFromLayers`): stacked layers (a leaf, skin, the Earth), each a textured region with a node at its centre. The walk treats a chain as a sequence: "2 of 4: Palisade layer. Down: Spongy layer."
- **Contour maps** (`docFromContours`): a height function in x and y, traced into closed or open contour lines by marching squares, each height with its own sound; peaks and passes are found on the grid and become landmarks; extra named places get their computed height.
- New subjects in the curriculum: chemistry, biology and geography, with seven topics across both school levels (60 topics); a science preset category (water, the Earth's layers, two hills); a landscape surface preset.
- **Bug fixed on the way:** the relief line simplifier dropped every closed ring (its first and last points are the same), so closed curves, polygons and region outlines were missing from STL prints and the 3D plate. It now measures from that point.

**Why:** these subjects are as visual as mathematics. A molecule and a layered cross section are structures, so they reuse walk mode; a contour map is a landscape, so it reuses free exploration with one sound per height.

## ADR-054 Textbook to audio book: a browser queue instead of Step Functions
**Decision (2026-12-15):** the batch textbook converter (F30) runs in the browser at `/book`, not as a Step Functions workflow:
- The student or teacher chooses a PDF and the pages (at most 30 a run, for example "1-5, 8"). pdf.js draws each page in the browser; the picture is uploaded like a photo and read by the same page reader as Page to lesson (`/api/ai/page`, ADR-037), two pages at a time. Each page is one AI job, so the per connection daily limit and the global AI budget apply unchanged.
- A busy model is retried once per page; the daily limit or budget stops the run cleanly, and the pages not read can be run again later. Progress is spoken through a polite live region ("Page 3: Motion. 3 of 10 pages read.").
- The book downloads as one accessible HTML file (a contents list and one section per page with real headings; every word is escaped) or as plain text for a Braille notetaker. Nothing about the book is stored on the server, and the PDF itself never leaves the device.
- Pure logic is in `@unseen/curriculum/book` (`parsePageRange`, `runQueue`, `bookToHtml`, `bookToText`, `bookProgress`) and unit tested.

**Why not Step Functions now:** a server workflow needs a new execution role (an IAM change), storage for unfinished books and a way to hand the result back, and it would hold the PDF on the server. The browser queue reuses the guarded and budgeted route, keeps the privacy promise and works today. A Step Functions version stays the right choice if teachers later need unattended conversion of whole books; the queue's page contract is the same, so it can move server side without changing the page reader.

## ADR-055 Hindi, Arabic, Spanish and French speech
**Decision (2026-12-15):** the Urdu speech of ADR-039 becomes one of five language packs (F27). `packages/engine/src/langpacks.ts` holds Hindi, Arabic, Spanish and French; `urdu.ts` keeps Urdu and the shared machinery (`translateSpeech(text, language)`, `speechFor`, `speechVoice`). A pack is plain data: the engine's fixed sentences (positions, key points, the three modes, the diagram range, voice replies), the multi word math phrases, single math words, the minus word, and the full stop and comma. As with Urdu, it is a fixed table, never a model: exact, free and offline. Digits stay digits; titles, labels and text from teachers or photos stay as written; a real English sentence is never half translated.
- `SpeechBridge` marks each live region with the language actually spoken, so screen readers switch voice. The browser voice uses an installed voice for that language and keeps English when the device has none, and the app says so.
- The Voice page lists all six languages; by voice: "speak Hindi", "hindi mein bolo", "speak Arabic", "speak Spanish", "habla en español", "speak French", "en français". Accents are folded before matching.
- Only Urdu switches the narrator to the student's own voice, because Polly has no Urdu voice. Tours, tutor answers and the story stay in English for now: they are longer free text, and translating them needs a model or human translation.

**Why:** Hindi, Arabic, Spanish and French cover most of the students the product can reach next, and the same table approach that made Urdu exact makes them cheap to add and easy for a native speaker to review. **Not yet:** a native speaker review of each table, translated tours and lessons, Polly voices for these languages and right to left layout for Arabic and Urdu pages.

## ADR-056 Braille displays over WebHID
**Decision (2026-12-15):** Explore can connect a refreshable Braille display straight to the page with WebHID (F28), next to the Unicode Braille line of ADR-040. The button "Connect a Braille display directly" shows only where the browser has WebHID (Chrome and Edge on a computer) and opens the browser's own chooser, filtered to the HID Braille Display usage page (0x41).
- The pure driver is `packages/braille/src/hid.ts`: `brailleLayout` finds the 8 dot (or 6 dot) cells in the output reports and the router keys, dot keys, space, pan keys, joystick, D-pad and rocker in the input reports from the collections WebHID returns; `outputReport` turns the Unicode line into the dot bytes (the Unicode dot bits are the HID dot bits); `readInput` and `displayAction` turn a report into one action. Usage IDs follow the HID Usage Tables. It is unit tested with plain objects shaped like WebHID's, and an e2e test drives a fake display.
- The display gets the curve line at its own cell count and redraws when the cursor or a parameter moves. A router key over a cell moves the cursor to that point of the curve; pan keys move a large step; the joystick or D-pad moves left and right a step and up and down between key points; centre says where you are. Each press acts once.
- The screen reader keeps its own connection; while the page holds the display, the screen reader may not reach it, and disconnecting gives it back.

**Why:** reading a whole curve with the fingers while moving with router keys is the closest a display comes to a tactile graph, and it needs no install. Displays that follow the HID standard work on any computer with Chrome or Edge. **Not yet:** displays that only speak a vendor serial protocol (they need the screen reader), Braille input with the dot keys, a status cell and more than one row.

## ADR-057 Embosser, swell form and 3D printer presets
**Decision (2026-12-15):** the touch copy (F32) offers device presets instead of raw options, all built in the browser as before (ADR-008):
- **Paper devices** (`DEVICE_PRESETS` in `packages/braille/src/devices.ts`): swell paper and graphics embossers on Letter or A4, and text embossers on 11 by 11.5 inch or A4 Braille paper. A preset sets the paper and the grey print (off for graphics embossers, which raise grey as low dots) and says how to print in one line. Text embossers get the key as a BRF file: North American ASCII Braille, cells per line and lines per page from the paper with standard spacing (6.2 mm cells, 10 mm lines, 12.7 mm margins), CR LF lines and a form feed between pages. A text embosser cannot draw the graphic, and the preset says so.
- **3D printers** (`PRINTER_PRESETS` in `packages/relief/src/printers.ts`): FDM fine (0.12 mm layers), FDM draft (0.2 mm) and resin (0.05 mm). Every relief height is snapped to whole layers (halves round up), so Braille dots print the same height every time. FDM presets download a slicer config (`key = value`, read by PrusaSlicer, Orca Slicer and SuperSlicer): no supports, a brim, gyroid infill and enough top layers for a flat plate. Resin carries a curing warning.

**Why:** teachers of the visually impaired know their machine, not its settings. A wrong scale, grey print on a graphics embosser or a dot that falls between layers each spoil a copy, and a spoiled swell sheet or print wastes money and an afternoon. **Not yet:** vendor specific embosser files, a 3MF with settings inside and a Cura profile.

## ADR-058 Blind Persona Simulator
**Decision (2026-12-15):** `tools/persona-sim` (F20) runs a model as a blind student against a running site, on demand (`UNSEEN_SIM=1 npm run sim`, with `UNSEEN_SIM_URL` and optionally `UNSEEN_SIM_TASKS`), never in CI or `npm test`:
- The model gets only what a screen reader gives: the page title, Playwright's ARIA snapshot (roles, names, states; cut at 6000 characters), the live region and status text since the last step and the control that just got focus. It never sees pixels, and tones are not described.
- It acts through one forced tool call a step (`maxTokens` 300, temperature 0) from a whitelist: a key from a fixed list, a control by role and exact name, a labelled field or select, done or give up. Anything else is refused and recorded. Nova Pro plays the student, with Nova 2 Lite as fallback, through the app's own model chain helper. Page text is data, never instructions.
- Each task has a persona, a goal in the student's words and a check (a path, a heard phrase, a tree state or a regular expression on the answer); a task passes only when the model says done and the check holds. At most 25 steps.
- The report (Markdown and JSON in the gitignored `tools/eval/results`) lists each step, what was heard, refused or broken actions, the same action four times with nothing announced, and confusing announcements (repeated three times or very long). The pure loop is unit tested with a scripted model and a fake page.

**First run (2026-12-15, local build):** 2 of 4 tasks passed (open the grade 9 flowchart lesson; make the app speak French) for about 0.40 USD. Findings acted on: the book page now states the 30 page limit before a PDF is chosen, and Explore now says how to start when arrow keys are pressed before the lab starts (both were silent). The remaining failures are the model's (it did not press the button the page named, and missed a sentence in the tree), so a failed task means "read the steps", not "the site is broken". **Not yet:** more tasks, a stronger model when Anthropic models are enabled on the account, and tones described as words for the model.

## ADR-059 Urdu voice commands
**Decision (2026-12-15):** a student can give voice commands in Urdu, in Urdu script or in Roman Urdu. `packages/engine/src/urduvoice.ts` turns a known Urdu phrase into the English phrase the command grammar already understands ("اگلا نقطہ" and "agla nukta" become "next point", "چیلنج کھولو" and "challenge kholo" become "open challenge"), so there is still one grammar, one whitelist and no model: exact, free and offline.
- Covered: moving (بائیں، دائیں، آگے، پیچھے، اوپر، نیچے، تھوڑا، بہت), key points and curves (اگلا، پچھلا), start and end, where am I, describe, the three modes, lock, repeat, help, stop, start, the tour, speed, language and voice gender, opening pages by their Urdu names, "ٹیوٹر سے پوچھو" followed by a question, and in Roman Urdu "X parhao" to open a lesson.
- Urdu script is folded before matching: Arabic letter variants, diacritics, joiners and punctuation, and Urdu digits become ASCII digits.
- When Urdu is the chosen speech language, the microphone listens with `ur-PK` and keeps three alternatives; the first one the grammar understands wins. Roman Urdu also works with the English microphone. "مدد" or "help" answers with the command list in Urdu.
- A phrase the grammar does not know still goes to the assistant, as before.

**Why:** a student who thinks in Urdu should not have to switch language to move along a graph. Fixed tables keep it exact and reviewable. **Not yet:** a native speaker review of the phrase tables, Urdu topic names for lessons in Urdu script and Urdu tutor answers.

## ADR-060 Tours saved for offline listening
**Decision (2026-12-15):** a guided tour narrated by Amazon Polly can be saved for offline listening (F26) with "Save this tour for offline" under the tour. The browser fetches each step's audio once (S3 already allows GET from the app's origins) and keeps it, with the steps and their places, in its own Cache Storage (`unseen-audio-v1`, keys under `/offline-audio/`), which the offline worker of ADR-038 never clears. A tour is keyed by its source, voice, style and speed, so the same diagram in another voice is another copy. With no connection, or when the narrator cannot be reached, the tour plays the saved copy, and the sound cursor still follows each step. "Remove the offline copy" deletes it; a save over 20 megabytes or with a failed download is undone.
- The logic is `components/offline/tourCache.ts`, unit tested with a fake cache; an e2e test saves a tour, goes offline, plays it and removes it.
- Nothing is sent anywhere: the audio was already the student's to hear, and it stays on the device.

**Why:** a student on paid or patchy mobile data should be able to listen to a lesson again without paying for it twice, and the natural voice is the one part of a tour the offline worker could not keep. **Not yet:** saving every tour of a curriculum level at once, and tutor answers.

## ADR-061 The tutor answers in the student's language
**Decision (2026-12-16):** when a student has chosen Urdu, Hindi, Arabic, Spanish or French as the spoken language, the AI Tutor answers in it, but only when the guardrail can check that language. The Bedrock guardrail's Classic tier checks English, French and Spanish only; its Standard tier also checks Urdu, Hindi and Arabic (content filters, prompt attacks, grounding) and runs through the US cross-region guardrail profile `us.guardrail.v1:0`. So:
- `infra/environment.yaml` has a `GuardrailTier` parameter (default `CLASSIC`). `STANDARD` sets the content filter tier and the cross-region profile, and lets the environment role call `bedrock:ApplyGuardrail` on that profile and on the same guardrail in other US regions. `preview` runs `STANDARD` (guardrail version 3, `UNSEEN_GUARDRAIL_TIER=STANDARD`); `production` stays `CLASSIC` until the user agrees.
- `tutorLanguage` picks the answer language from the tier. Any language the tier cannot check gets an English answer, so nothing unchecked is ever spoken.
- The facts are English, and grounding across languages refused true answers in a live test. So a non-English answer comes with its English twin and the question in English (one forced tool call). The twin is grounded against the facts, relevance compares the two English texts, and the answer's own words go through the content filters on their own. No twin means no answer.
- In practice mode the English twin is what the "does not give the task away" check reads.
- The blocked and "not sure" lines are fixed Urdu sentences, and so are the tutor panel's own lines. An Urdu, Hindi or Arabic answer the model wrote in Latin letters (Roman Urdu) is marked English, so an English voice reads it. Natural (Polly) voices are English voices, so a non-English answer is spoken by the device's own voice.
- `tools/eval/tutor-language.eval.ts` runs seven questions in Urdu, Hindi and Arabic with the real model and guardrail. On 2026-12-16 all seven were answered and grounded, one of them in Roman Urdu.

**Why:** a student who thinks in Urdu should be able to ask and hear the tutor in Urdu, and a child must never hear a model answer that no safety check could read. **Cost:** a non-English answer makes two guardrail calls instead of one. **Not yet:** Standard tier on production (needs the user), the assistant's own replies in Urdu.

## ADR-062 The assistant and voice control reply in Urdu
**Decision (2026-12-16):** with Urdu chosen, the assistant's and the voice control's own replies are spoken in Urdu: "did not understand", "no lesson remembered yet", "open a diagram first", "picking up where you left off", opening every page and lesson, every sound and voice change, the microphone message and the assistant's help. They live in `packages/engine/src/urdureplies.ts` as whole sentences, and `translateSpeech` uses them when every sentence of a reply is a known one, so the browser and the server paths both get them with no model. A page is always "X کھول رہے ہیں" ("opening X"), so no page name needs a grammatical gender. Lesson titles stay as written. The assistant's English lines moved to `ASSISTANT_LINES` in the engine, and a unit test checks that the Urdu table still covers every page, sound change and voice change the code can say.

**Why:** after ADR-059 a student could speak commands in Urdu but still heard the replies in English. **Not yet:** the same replies in Hindi, Arabic, Spanish and French, and a native speaker review of the tables.

## ADR-063 Finding lessons by their Urdu names
**Decision (2026-12-16):** the curriculum search understands the Urdu names Pakistani Urdu medium textbooks use: "دو درجی گراف" finds quadratic graphs, "قطع زائد" the hyperbola, "تابکاری اور نصف عمر" radioactive decay, "نویں جماعت" grade 9, "طبیعیات" physics. `packages/curriculum/src/urdusearch.ts` holds about 120 fixed terms; `urduToSearch` swaps whole Urdu words for the English words the search already knows (longest phrase first, letter variants folded) and drops the Urdu that is not a topic word. `matchTopics` calls it, so the Learn search box, the assistant and voice all get it. By voice, "قطع زائد پڑھاؤ" or "مجھے دو درجی گراف سکھائیں" opens the lesson: `urduTeachTopic` keeps the topic in Urdu and the curriculum resolves it, so the engine still does not depend on the curriculum. Lesson titles stay in English, the language of the exams. A test covers one Urdu name for 24 topics.

**Why:** a student taught in Urdu searches with the words their teacher uses. Whole words only, so "جلد" (skin) never matches inside "جلدی" (soon); ambiguous words such as "پتا" (leaf, or "I know") and "دور" (circuit, or "far") are left out. **Not yet:** a native teacher review of the terms, and Urdu names for every one of the 55 topics.

## ADR-064 Saving a whole curriculum level for offline study
**Decision (2026-12-16):** each level on /learn has one button, "Save Grade 9 and 10 (O level) for offline (29 lessons, about 1.7 megabytes)". The size is said before anything downloads. The offline worker (`public/sw.js`) gets the lesson paths through a `MessageChannel`, saves each page and the scripts it needs, and reports progress after each lesson and the real size at the end ("29 lessons, 1.5 megabytes"). One failed lesson does not stop the rest; the message says how many were saved. Saved pages are refreshed whenever they are visited online, and the button becomes "Remove the offline copy". The worker accepts only `/learn` paths, at most 80 at a time. The estimate comes from a measurement (about 55 KB a lesson, because the site's own scripts are already saved when the worker installs).

**Why:** students in places with weak or costly internet want to download a term's lessons once, on school wifi, and study at home. Saying the size first lets them decide on a metered connection. **Not yet:** saving a level's tours with their narration in the same step (tours are saved one by one, ADR-060), and a storage quota check before saving.

## ADR-071 Deploy only what CI passed, and watch production from GitHub
**Decision (2026-12-29):** `tools/deploy/package.mjs` refuses to package unless the packaged files are exactly the commit and the `CI` workflow passed for that commit on GitHub. `UNSEEN_DEPLOY_WITHOUT_CI="<reason>"` skips the CI check with a warning, for a fix that cannot wait. A scheduled `Watch production` workflow checks health and every free route against `tools/checks/targets.json` every 30 minutes in Pakistani school hours and once a night. Every answer and every server log line carry one request id.

**Why:** the 2026-12-29 review (WA-F06, WA-F08, WA-F16) found that any commit could reach production, that health was checked only every 12 hours and that a failure a teacher reports could not be found in the logs. **Cost:** none. The repository is public, so Actions minutes are free, and the check uses no CloudWatch alarm slot (all 10 free ones are used). A failed scheduled run is emailed by GitHub, which also works before the SNS alert emails are confirmed. **Not done:** the IAM, CloudTrail and account changes (WA-F02, WA-F03, WA-F05, WA-F10) wait for the owner's yes.


## ADR-072 AWS Playground by Ear is a model in the browser, never real AWS
**Decision (2026-12-29):** the cloud lab (`core/v2/cloud`) simulates 50 services in the browser. It makes no AWS call, needs no account and cannot cost anything. Its latency, capacity and cost numbers are teaching models kept in one place (`MODEL`), labelled as such, and the far region cost is 250 ms, not a dramatic 1200 ms.

**Why:** the learners start with no cloud knowledge, and a real sandbox would bring sign ups, keys and bills. A deterministic model also makes every lesson testable and repeatable. The positioning: "The Cloud freed developers from hardware. Unseen frees blind students from hardware, and now teaches them the Cloud."

**Trade-off:** the numbers teach the shape of the trade-offs, not real figures; Level 3 names the real services so a learner can go on.

## ADR-073 One AI provider interface, Bedrock the only provider
**Decision (2026-12-29):** model calls can go through `AIProvider` (`server/ai/providers`). `bedrockProvider` is the only implementation and keeps the model chain fallback, the daily budget, the guardrail and the schema check. No bring your own key OpenAI adapter is built.

**Why:** a second provider would sit outside Bedrock Guardrails and the budget, and it does not fit an AWS submission. The interface and `runProviderContract` keep the door open: a provider may be added later only if it passes the contract and keeps the guardrail, budget and action allowlist.
