# Frontend Handoff (read this first, frontend team and coding agents)

You are building the visual and 3D layer of Unseen: Next.js, Three.js, WebGL, GLSL shaders, HTML, CSS and JS. The core team owns all logic, data, AI and AWS. This file tells you what you can use, what you own and the rules you must not break.

Status: `@unseen/tactile-schema` and `@unseen/engine` are implemented and tested. `@unseen/sdk`, `@unseen/braille` and `@unseen/relief` are planned. A working example of every engine call is in `app/reference/challenge/ChallengeClient.tsx`.

## 1. Who owns what

Since 2026-12-13 the core team owns every path, frontend included (ADR-042). The split below is kept as a map of the code, not of people.

| Path | Part | Notes |
|---|---|---|
| `app/(site)/**` | Flagship site | pages and the site shell (stage, motion, voice) |
| `components/**` | Flagship site | `stage/` (shared canvas, tiers, views), `motion/` (Lenis and GSAP) |
| `scenes/**`, `shaders/**` | Flagship site | React Three Fiber scenes, GLSL as TypeScript strings |
| `styles/**`, `public/assets/**` | Flagship site | CSS tokens, images, models |
| `app/api/**`, `server/**` | Core | route handlers and server logic; the endpoints are frozen |
| `migrations/**`, `amplify.jsonc`, `next.config.ts`, `app/layout.tsx` | Core | change with care |
| `packages/**`, `infra/**`, `tools/**` | Core | import from packages, never copy their code |
| `docs/**` | Both | |

## 2. What you import

```ts
import { TactileDoc } from "@unseen/tactile-schema";        // types for every diagram
import { createExplorer } from "@unseen/engine";            // audio, haptics, navigation
import { createUnseenClient } from "@unseen/sdk";           // API, auth, classroom realtime
import { layoutTactile, pageToSvg, pagesToPdf } from "@unseen/braille"; // touch copies
import { pageToStl } from "@unseen/relief";                 // 3D print
import { TOPICS, topicById, matchTopic } from "@unseen/curriculum"; // structured lessons
```

### Engine (implemented)

```ts
import { createExplorer, AudioRenderer, Haptics, SpeechBridge, keyToAction, BlindfoldChallenge } from "@unseen/engine";

const explorer = createExplorer(doc);                 // mode "trace" for curves, "free" otherwise
const audio = new AudioRenderer();
await audio.start();                                  // call inside a click or key handler
audio.attach(explorer);                               // sound
new Haptics().attach(explorer);                       // vibration or gamepad rumble when available
new SpeechBridge({ mode: "voice", politeRegion, assertiveRegion }).attach(explorer); // speech + live regions

explorer.on("cursor", ({ at, mode, elementId }) => {/* move your 3D cursor to at = [x, y] */});
explorer.on("cue", ({ kind, pan, landmark }) => {/* visual echo: axis click, landmark glow */});
explorer.on("tone", ({ hz, pan, gain, active }) => {/* optional: drive a shader from the sound */});
explorer.on("params", ({ values }) => {/* a slider changed (teacher or student) */});

window.addEventListener("keydown", (e) => {
  const action = keyToAction(e, explorer.currentMode);
  if (action?.kind === "command") { e.preventDefault(); explorer.command(action.command); }
});
explorer.command({ type: "moveTo", x: 1.5 });         // pointer and touch input
explorer.command({ type: "setParam", id: "a", value: 2 });
explorer.dispose();
```

Events: `cursor`, `tone`, `cue`, `speech`, `params`, `landmarks`. Commands: `move`, `moveTo`, `home`, `end`, `nextElement`, `prevElement`, `nextLandmark`, `prevLandmark`, `setMode`, `toggleMode`, `whereAmI`, `describe`, `setParam`. Key bindings for help screens: `KEY_BINDINGS`.

Also from `@unseen/engine`:

- `docFromEquations({ equations: ["x^2 - 4x + 3"], xRange: [-2, 6] })` builds an exact document with landmarks, no AI.
- `verifyTactileDoc(doc)` returns `{ checks, confidence, correctedLandmarks, summary }`. Show warn and fail checks to teachers.
- `processTactileDoc(doc, { repair? })` is the one post processing step Photo to Tactile uses: deterministic repair, then verification, exact function landmarks and the circuit solution. It returns `{ doc, report }`. `repairTactileDoc(doc)` alone returns `{ doc, actions }`; `extractValue(text, "resistor" | "battery")` reads "4.7 kΩ" or "9V" from a label. Repair adds pass checks to the report, one per kind of fix: `repair.nodes_merged`, `repair.wires_dropped`, `repair.nodes_dropped`, `repair.values` (circuits) and `repair.closed`, `repair.grid`, `repair.axis`, `repair.parallel`, `repair.right_angle`, `repair.equal_sides`, `repair.corners`, `repair.outline` (separate sides joined into one shape), `repair.named` (a written shape name such as "Equilateral triangle" used to make the shape exact) (geometry). For graphs, `repair.curve.<element id>` means a traced `curve` was replaced by the exact `function` it follows (a line, parabola, exponential or sine wave with simple numbers), so its key points are computed. `fitCurve(points)` does the fit on its own and returns `{ family, expr, error, domain }` or null. Show them to teachers as "fixed automatically"; a student hears the repaired diagram only.
- `presets()` and `PRESET_CATEGORIES`: twelve verified diagrams in seven categories (functions, circuits, geometry, statistics, motion and waves, CS trees, calculus). `presetById(id)`.
- `solveCircuit(doc)` (exact DC node voltages and currents; a battery goes `from` minus `to` plus) and `circuitLandmarks(doc, solution)`. `measurePolygon`, `polygonLandmarks`, `docFromBarChart`, `docFromTree`.
- Sounds: `SOUND_LIBRARY` (38 earcons, one per meaning), `audio.play(id, pan)`, `audio.playLegend(speak)` (the 5 second guide), `soundForScore(score)`, `audio.setStyle("musical" | "precise")`. Use `precise` when a score depends on pitch.
- Challenge commands: send every challenge input through `challenge.command(cmd)`, not `challenge.explorer.command`. It refuses `nextLandmark`, `prevLandmark` and `describe` (they would give the answer away) with a spoken "Find it by listening", and returns false. `explorer.announce(text, priority?)` speaks through whatever listens for speech.
- Touch: map a finger to `explorer.command({ type: "moveTo", x, y? })`, x across the width of the surface and, in free mode only (`explorer.currentMode`), y from top (`space.y.max`) to bottom. Use `touch-action: none` on that surface only. Screen readers take over single finger gestures, so also offer buttons for `move`, `prevLandmark`, `nextLandmark`, `nextElement` and `whereAmI`; with TalkBack or VoiceOver the pass through gesture is double tap and hold, then drag. A challenge run made with touch posts `inputKind: "touch"`.
- Blindfold Reveal: `ChallengeResult.trail` is the cursor path from start to lock (at most `TRAIL_LIMIT`, 600, points, thinned evenly). `challenge.targetCurve(n)` samples the real curve. `pathTones(points, doc.space)` maps points to the explorer's pitch and pan, and `audio.playPath(tones, seconds, timbre?)` plays them. `describeTrail(trail)` gives one spoken sentence. The reference client plays: "Here is your path", the trail, "Here is the real curve", the curve, then the summary; R replays.
- Homework: `new HomeworkSession(doc, task)` wraps an explorer and adds `mark()`, `connect()`, `undo()`, `submit()` (answer, replay log, duration, instant grade). Events `marks`, `edges`, `message`. `keyToAction` returns `mark` (M), `connect` (C) and `undo` (U or Backspace). `gradeHomework`, `validateTask`, `drawBackTask(doc)` (strips connections for a rebuild task) and `buildReplay(doc, task, actions)` for the teacher view.

### HTTP API (implemented, live on preview)

All responses are JSON with `cache-control: no-store`. Errors look like `{ "error": "code" }`.

| Method and path | Body | Success | Notes |
|---|---|---|---|
| `GET /api/health` | | 200 `{ status, checks.database, maintenance? }` | 503 when degraded. `maintenance` appears on every ping; `ran` is true on the first two pings of a day, when retention cleanup and the tour pre-warm ran |
| `POST /api/challenge/runs` | `{ diagramId, targetKind, errorRatio, score, durationMs, usedHaptics?, inputKind? }` | 201 | 60 per hour per visitor |
| `GET /api/challenge/runs` | | 200 `{ runs, averageScore, perfectRuns }` | impact numbers |
| `POST /api/diagrams/from-equation` | `{ equations: string[1..4], title?, xRange?, yRange?, locale? }` | 200 `{ doc, verification }` | 422 `{ message }` for a bad equation |
| `POST /api/uploads` | `{ contentType: "image/png" or "image/jpeg" or "image/webp" or "image/gif" }` | 201 `{ key, url, fields, maxBytes }` | POST the file to `url` as multipart with every field first, then `file` |
| `POST /api/ai/jobs` | `{ imageKey, hint? }` | 201 job | 10 per day per visitor |
| `POST /api/ai/jobs/{id}/extract` | | 200 job (`extracted`) | about 20 seconds |
| `POST /api/ai/jobs/{id}/check` | | 200 job (`done`) | about 2 seconds |
| `GET /api/ai/jobs/{id}` | | 200 job | the id is the capability |
| `GET /api/diagrams/presets` | | 200 `{ categories: [{ id, title, docs }] }` | static |
| `POST /api/assignments` | `{ title, doc, task, dueAt? }` | 201 `{ id, code }` | signed-in teacher with a profile; 401 `sign_in_required`, 403 `teacher_profile_required`, 400 with the reason |
| `GET /api/assignments/{code}` | | 200 `{ title, doc, task, open, dueAt }` | no sign-in; the task target (answer key) is never sent |
| `POST /api/assignments/{code}/submit` | `{ studentName, answer, actions, durationMs }` | 201 `{ grade }` | the server grades again; 409 `closed`; 30 per hour per device |
| `POST /api/classrooms` | `{ title, doc }` | 201 `{ id, code, snapshot, events }` | signed-in teacher with a profile. Starts a live class with a 6 digit code and closes the teacher's previous one. `events` is the teacher's own signal channel |
| `POST /api/classrooms/{code}/join` | `{ name }` | 200 `{ snapshot, events }` | no sign-in. `events` is the students' channel; null when realtime is off (then poll) |
| `GET /api/classrooms/{code}` | | 200 `{ snapshot }` | the polling fallback; 404 once the class ends or expires (4 hours) |
| `PATCH /api/classrooms/{code}` | one or more of `{ params, doc, title, message, end: true }` | 200 `{ snapshot }` | the class's teacher only (404 for others). Values are clamped to each param's range; unknown params 400 |
| `POST /api/classrooms/{code}/signals` | `{ name, kind: "found" or "help" or "left" }` | 201 | no sign-in; pushed to the teacher |
| `GET /api/classrooms/{code}/signals?after={id}` | | 200 `{ signals }` | the teacher's polling fallback |
| `DELETE /api/classrooms/{code}` | | 200 `{ deleted }` | the class's teacher only. Ends the class if open (students hear it end), then deletes it and its signals. 404 for others |
| `DELETE /api/assignments/{code}/submissions` | `{ id }` or `{ studentName }` | 200 `{ deleted }` (a count) | the assignment's teacher only. One submission, or all under a first name (case and spacing ignored) |
| `GET /api/me` | | 200 `{ account, teacher, diagrams, assignments, submissions, classrooms, photoJobs, exportedAt }` | signed in. Everything the account holds, for a "Download my data" button |
| `DELETE /api/me` | `{ confirm: "delete my account" }` | 200 `{ deleted: true }` | signed in. Deletes the account and everything it owns, now and for good. 400 `confirmation_required` without the exact phrase. Sign the user out in the browser afterwards |

#### Live Classroom realtime contract

Types live in `lib/classroomProtocol.ts`; the browser client is `LiveChannel` in `lib/liveChannel.ts` (use it, do not open sockets yourself).

- `snapshot`: `{ code, title, doc, params, version, open, message }`. The snapshot in Postgres is the truth; events are hints.
- Students' channel events: `{ type: "params", version, values }`, `{ type: "doc", version }` (fetch the snapshot, the doc is not pushed), `{ type: "message", version, text }`, `{ type: "end", version }`. Ignore any event whose `version` is not newer than what you have.
- Teacher's channel events: `{ type: "signal", id, name, kind, at }` with `kind` `joined`, `found`, `help` or `left`.
- `new LiveChannel({ connection: events, onEvent, onStatus, poll }).start()` subscribes over AppSync Events with the public API key, and while the socket is down calls `poll()` every 2 seconds and retries with backoff. Status is `connecting`, `live`, `polling` or `closed`; announce `polling` so a blind student knows the class is still followed.
- Throttle teacher slider moves to at most 10 requests per second: send the first move at once, merge later moves and send them when the 100 ms window ends (see `LiveClass` in `app/reference/teacher/TeacherClient.tsx`). `PATCH` answers carry a `Server-Timing` header (`auth`, `lookup`, `sign`, `write`, `publish`).
- Accessibility: play `param` on a teacher change, `teacher` plus speech for a message, `join` and `leave` on entry and end. Reference student page: `/reference/join` (`?code=` prefills the code).

A job is `{ id, status, confidence, doc, report, crosscheck, error, createdAt }`. Status moves `created`, `extracting`, `extracted`, `checking`, `done` or `failed`. Steps are idempotent. If a step answers 502 or 504, the server is still working: poll `GET /api/ai/jobs/{id}` every 2 seconds. 503 `daily_ai_budget_reached` means the daily AI budget is spent.

Show confidence honestly. `high`: every check agreed. `medium`: a teacher should glance at it. `low`: a teacher must review it before a student relies on it. `crosscheck.mismatches` lists what the second model saw differently, in plain sentences. The reference client at `app/reference/photo/PhotoClient.tsx` shows the whole sequence, including resizing to 2048 pixels before upload.

### Guided audio tours (implemented)

`POST /api/tours` with `{ source, voice?, style?, speed? }`.

- `source`: `{ kind: "preset", id }`, `{ kind: "topic", id }` (a curriculum topic), `{ kind: "library", id }` (published only), `{ kind: "job", id }` (status `done` only) or `{ kind: "equation", equations, xRange?, yRange? }` (rebuilt on the server, title spoken as "Your graph").
- `voice`, `style`, `speed`: a choice from the voice catalog (see "Voices" below); unknown values fall back to Ruth, Natural, normal speed. `speed` is 0.5 to 2 and snaps to 0.8, 0.9, 1, 1.15 or 1.3.
- Answer: `{ voice, style, engine, exactMarks, steps: [{ text, at?, audioUrl, marksUrl }], synthesized }`. `audioUrl` is a presigned S3 URL valid for one hour, or `null`: then speak `text` with the browser voice. `at` is the place the step is about; move the sound cursor there while it plays.
- Speech marks (ADR-024): `marksUrl` is a presigned URL of a JSON array of `SpeechMark` `{ t, type: "word" or "sentence", start, end, value }`, where `t` is milliseconds into that step's audio and `start` and `end` are character offsets in the step's `text`. Use it to highlight the word being spoken (for low vision students) or to show the sentence on a Braille display. It is `null` for generative voices (`exactMarks: false`, the default voice Ruth is one): then call `estimateWordMarks(text, audio.duration * 1000)` from `@unseen/engine`. `wordAt(marks, audio.currentTime * 1000)` gives the current word. Never put highlighted words in a live region.
- Pre-warm: tours of every built-in example, every curriculum topic and the 40 newest published library diagrams are made in the default voice once a day, so the first play is instant.
- Errors: 400 `invalid_body`, 404 `not_found`, 429 `rate_limited` (240 per network per hour), 503 `unavailable`. On any error build the tour in the browser with `buildTour(doc)` from `@unseen/engine` and speak it; the reference player does this.
- Engine: `buildTour(doc, { title?, maxSteps? })` returns `TourStep[]`; `speakable(text)` turns print math (`x^2 - 4x`) into words (`x squared minus 4 x`).
- Accessibility: the tour must be pausable, skippable step by step and stoppable from the keyboard. Do not also put the step text in a live region while Polly audio plays, or a screen reader user hears it twice; browser voice steps go through `SpeechBridge.speak`, which respects the user's screen reader mode. Reference: `app/_preview/TourPlayer.tsx`.

### Voices (implemented)

- Catalog: `LANGUAGES`, `STYLES`, `SPEEDS`, `resolveVoice`, `stylesFor`, `findVoice` from `@unseen/engine`, also served by `GET /api/voices` (cached one hour). Each voice has `id` (Polly VoiceId), `gender`, `age`, `accent`, `accentLabel`, `engines`, `description` and optional `alsoSpeaks`.
- `POST /api/voices/sample` with `{ voice, style?, speed? }` speaks the language's fixed sample sentence: `{ voice, style, engine, text, audioUrl }`. `audioUrl` null: speak `text` with the browser voice. 400, 429 (shares the tour limit), 503.
- The tutor speaks too: add `voice: { voice, style?, speed? }` to `POST /api/tutor` and the answer comes with `audioUrl` (or null).
- Client settings: `useVoiceSettings()` from `app/_preview/voiceSettings.ts` returns `{ narrator: "natural" | "system", language, voice, style, speed }`, saved in `localStorage` under `unseen.voice`. When `narrator` is `system`, never call Polly: everything goes through `SpeechBridge`. Reference page: `/reference/voice`.

### Impact Dashboard (implemented)

- `GET /api/impact`: public totals, cached 60 seconds. `{ generatedAt, challenge, diagrams, teaching, audio, touchCopies, cost, activity }`; `activity` is 14 days of `{ day: "YYYY-MM-DD", count }` (UTC). Totals only: no names, ids or per person rows.
- `POST /api/impact/touch-copies` with `{ format: "pdf" | "svg" | "stl" }`: count one download. 204, 400 `invalid_body`, 429 `rate_limited` (120 per network per hour). Fire and forget with `keepalive: true`; never block a download on it.
- Accessibility: every number is text first; every chart has a table and a "Hear this chart" button that builds `docFromBarChart` and opens `/reference/explore?local=1`. Reference: `app/reference/impact/ImpactClient.tsx`.

### AI Tutor (implemented)

`POST /api/tutor` with `{ source, question, history?, params?, cursor?, practice? }`.

- `source`: the same trusted sources as tours (`preset`, `topic`, `library`, `job`, `equation`). Any other document gets no tutor.
- `question`: 1 to 300 characters. `history`: up to 6 earlier turns `{ role: "student" | "tutor", text }`. `params`: current slider values. `cursor`: `[x, y]` of the sound cursor, or null.
- `practice`: `{ id, rung }` while the student works on a curriculum practice task (needs a `topic` source; 400 `invalid_practice` otherwise). `rung` (1, 2 or 3) is the hint level the student has reached: below 3 the tutor guides but never states the answer, and sends no `focus`.
- Answer: `{ answer, focus, outcome }`. `focus` is `{ id, at }` of the key point the answer is about, or null: move the sound cursor there. `outcome` is `answered`, `blocked_input` (the question was refused, the answer says why), `not_grounded` (the model's answer was replaced by facts from the diagram, or in practice by the ladder's hint) or `withheld` (in practice below rung 3 the answer gave the task away, so the ladder's own hint was said instead).
- Errors: 400 `invalid_body`, 404 `not_found`, 429 `rate_limited` (300 per network per hour), 503 `daily_ai_budget_reached` or `tutor_unavailable`.
- Accessibility: speak the answer with the student's voice or screen reader (`SpeechBridge.speak`); do not also put it in a live region. Keep the conversation as a plain list. Offer dictation only where the browser supports it; typing always works. Reference: `app/_preview/TutorPanel.tsx`.

### Voice control and self-voicing (implemented)

- Grammar (engine): `parseVoiceCommand(text)` returns one `VoiceAction` or null. Actions: `command` (an explorer `Command`, never `setParam` or `moveTo`), `navigate` (a `RouteId` from `VOICE_ROUTES`; the href is fixed there), `start`, `lock`, `repeat`, `help`, `stop`, `playTour`, `askTutor { question }`, `openTopic { topic, title }`. `parseVoiceCommand(text, { resolveTopic })` takes an optional resolver (the reference client passes `matchTopic` from `@unseen/curriculum`), so "study grade 11 hyperbola", "teach me about capacitors" or a bare topic name opens a lesson. Also `isVoiceAction(value, isTopic?)` (strict whitelist check; pass `isTopic` to accept only real topic ids), `VOICE_TOPIC_ID`, `confirmAction`, `VOICE_HELP`, `normalizePhrase`.
- `POST /api/voice-intent` with `{ phrase }` (1 to 200 characters), only for phrases the grammar does not know. Answer: `{ action, outcome }`, where `action` is a `VoiceAction` or null and `outcome` is `chosen`, `none` or `blocked_input`. The phrase passes the guardrail, then Nova 2 Lite picks ids through a forced tool; the server checks the result with `isVoiceAction`. The phrase is never stored or logged. Errors: 400 `invalid_body`, 429 `rate_limited` (600 per network per hour), 503 `daily_ai_budget_reached` or `voice_unavailable`.
- `POST /api/voices/page` with `{ path, voice, style?, speed? }` returns `{ text, audioUrl }`: the page's name and guidance from the site map, spoken once and cached. Never caller text. 404 `not_found` for an unknown path.
- The model can also pick `openTopic`; its `topic` is an enum of the real topic ids and the server writes the `title` from the curriculum, never from the model.
- Client contract: the browser always runs `isVoiceAction` on server answers before acting. Open `openTopic` as `/reference/explore?topic=<id>`. Push to talk is the V key outside text fields or a button; never listen all the time. Actions go out as a cancelable `unseen:voice` window event; a page that runs one calls `preventDefault()` (`useVoiceActions`). The challenge sends commands through `BlindfoldChallenge.command`, so voice cannot skip to the answer. Replies go to a polite live region; with self-voicing on (`VoiceSettings.selfVoicing`, off by default) they are also spoken, and each page is read on arrival. Reference: `app/_preview/VoiceControl.tsx`.

### Personal assistant (implemented, ADR-028)
One entry point for everything a student asks, by voice or text. The UI can use it in place of calling `/api/voice-intent` and `/api/tutor` separately.
- Live on preview since 2026-12-10 (checked: grammar, memory, voice change, model choice, engine answer and a refusal).
- `POST /api/assistant` with `{ text, source?, history?, params?, cursor?, voice?, memory? }`. `memory` is `{ topics: string[] }` (at most 5 topic ids, newest first) from `loadMemory()` in `app/_preview/assistantMemory.ts`; it makes "continue where I left off" and "what was I studying" work (ADR-030) and is never stored. `text` is 1 to 300 characters. `source` is the open diagram (same `DocSource` as the tutor); without it, diagram questions get a plain "open a diagram first" reply. `voice` is optional, as for the tutor.
- Answer: `{ say, action, tool, focus, via, outcome, audioUrl }`.
  - `say` is always set: speak it (or play `audioUrl`).
  - `action` is a `VoiceAction` for the browser to run (the same whitelist and handler as voice control: check it with `isVoiceAction`, then run it), or null when the reply is only spoken.
  - `tool` is an `AssistantToolId` from `ASSISTANT_TOOLS` (engine), or null.
  - `focus` is `{ id, at }`: move the sound cursor there.
  - `via` is `grammar` (no model, free), `engine` (an exact answer computed by the engine, free, ADR-029), `model` or `none`.
  - `outcome` is one of `done`, `answered`, `not_grounded`, `blocked_input`, `no_diagram`, `no_memory`, `not_built`, `not_understood`.
  - When `action` is set, speak `say` instead of your own confirmation: it can carry more ("Picking up where you left off. Opening the lesson: ...").
- How it works: the voice grammar first, then exact answers from the engine (slope, roots, vertex, current, power, angles, sides, area), then Nova 2 Lite picks one whitelisted action, then any other diagram question goes to the grounded tutor. When the day's AI budget is used up, grammar commands still work.
- Errors: 400 `invalid_body`, 404 `not_found` (source), 429 `rate_limited` (600 per network per hour), 503 `assistant_unavailable`. The student's words are never stored or logged.
- Engine: `ASSISTANT_TOOLS` (the tool list, with examples), `ASSISTANT_HELP` (the spoken help) and `toolForAction`.
- Voice action `setVoice` with `change` one of `slower`, `faster`, `normalSpeed`, `male`, `female` (`VOICE_CHANGES`). Run it with `applyVoiceChange(settings, change)` and save the result as the voice settings. The reference handler is in `app/_preview/VoiceControl.tsx`.
- Memory (engine): `AssistantMemory`, `cleanMemory`, `rememberTopic`, `memoryIntent`, `spokenList`, `MEMORY_TOPICS`. Client: `loadMemory`, `rememberLesson(topicId)` (call it when a lesson opens) and `forgetMemory` in `app/_preview/assistantMemory.ts`.
- The reference voice control now sends phrases the grammar does not know to `/api/assistant` (not `/api/voice-intent`), and the tutor panel answers exact questions with `answerExactly` before calling the tutor.
- Engine: `answerExactly(doc, question, { params?, cursor? })` returns `{ say, focus, kind }` or null, and `normalizeQuestion(text)`. The UI can call `answerExactly` directly for an offline answer with no network.
- Sound profile (ADR-033): voice action `{ kind: "setSound", change }` with `change` one of `SOUND_CHANGES` (`lowerPitch`, `higherPitch`, `widerRange`, `narrowerRange`, `mono`, `stereo`, `slowerSweep`, `fasterSweep`, `resetSound`). Run it with `applySoundChange(profile, change)` and save with `saveSoundProfile` (`app/_preview/soundProfile.ts`, also `loadSoundProfile` and the `useSoundProfile` hook; key `unseen.sound`). Build every `Explorer` with `{ sonify: sonifyFor(profile) }` and call `explorer.setSonify(sonifyFor(profile))` when the profile changes; scale whole path playback with `sweepSeconds(seconds, profile)` and pass the same config to `pathTones`. Engine: `SoundProfile`, `DEFAULT_SOUND_PROFILE`, `cleanSoundProfile`, `sonifyFor`, `sweepSeconds`, `describeSoundProfile`, `soundChange`. The model can choose `setSound` too.
- Draw by ear (ADR-032): voice action `{ kind: "build", spec }` with `spec` a `BuildSpec`: `{ kind: "function", expr }`, `{ kind: "circuit", volts, ohms, layout: "series" | "parallel" }` or `{ kind: "triangle", sides }`. Run it with `buildDoc(spec)`, which returns `{ ok: true, doc, say }` or `{ ok: false, say }`; store `doc` with `sessionStorage.setItem(LOCAL_DOC_KEY, JSON.stringify(doc))` and open `/reference/explore?local=1`. When Explore is already open, also send the window event `LOCAL_DOC_EVENT` (`app/reference/localDoc.ts`) so it loads the new diagram. The server never sends the document; it builds the same one to write `say`, and answers outcome `not_built` with `action: null` when the description cannot exist (for example sides 1, 2 and 10). Engine: `parseBuild(text)`, `spokenToExpr(text)`, `isBuildSpec`, `BUILD_LIMITS` (at most 6 resistors, 1000 volts, 120 characters of equation). Only the grammar makes build actions for now; the model does not.

### Structured curriculum (implemented)

`@unseen/curriculum` holds 60 hand built topics (F39, ADR-025): grade 9 and 10, grade 11 and 12 and first year university, in math, physics, statistics, computer science, chemistry, biology and geography. A topic is `{ id, level, subject, title, aliases, objectives, study, doc, practice }`. `doc` is an exact Tactile document (landmarks are computed, never guessed) and `practice` holds 2 or 3 tasks `{ id, prompt, task }` graded by `gradeHomework` from the engine. Nothing in it comes from a model.

- `GET /api/curriculum`: `{ levels: [{ id, title, subjects: [{ id, title, topics: TopicSummary[] }] }], topicCount }`. A `TopicSummary` is `{ id, level, subject, title, summary, practiceCount }`. Cached for an hour.
- `GET /api/curriculum?q=<phrase>`: `{ query, matches: (TopicSummary & { score })[] }`, the 5 best matches for a typed or spoken request such as "I want to study grade 11 math hyperbola". Empty when nothing matches. The phrase is not stored.
- `GET /api/curriculum/{topic}`: the full topic, or 404 `not_found`.
- Tours and the tutor take `{ kind: "topic", id }` as their source.
- Package: `TOPICS`, `topicById`, `TOPIC_ID`, `summarize`, `curriculumTree`, `matchTopics(query, limit)`, `matchTopic(query)`, `levelFromPhrase`, `subjectFromPhrase`, `LEVELS`, `SUBJECTS` and the builders (`graph`, `circuit`, `shape`, `network`, `topic`, `mark`) for new topics.
- Accessibility: read the objectives and the study script as plain text (headings and paragraphs), not through a live region; the student starts exploring when ready. Reference: the lesson section at the top of `app/reference/explore/ExploreClient.tsx` (`?topic=<id>`).

### Study, practice and mastery (implemented)

A topic is learned in three stages (F40, ADR-026): **Study** (hear the study script and explore), **Practice** (the topic's graded tasks, with a hint ladder) and **Master** (every task scored 80 or more on an attempt made without hints).

**Progress in the browser (default, nothing leaves the device).** `@unseen/curriculum` exports `createProgressStore(localStorage)` with `get(topicId)`, `all()`, `studied(topicId)`, `attempt(topicId, practiceId, score, hintsUsed)` and `clear()`, plus the pure helpers `recordAttempt`, `markStudied`, `isMastered`, `stageOf(topic, progress)` (`new`, `studied`, `practising`, `mastered`), `nextStep(topic, progress)` (`study`, `practice` with `practiceId` and `index`, or `done`), `speakProgress(topic, progress)` (one spoken line) and `MASTERY_SCORE` (80). Corrupt or old data is dropped, never thrown.

**Practice routes**

| Route | Body | Answer | Notes |
|---|---|---|---|
| `POST /api/curriculum/{topic}/practice/{practice}` | `{ answer: { cursor, marks, params, edges }, hintsUsed? }` | 200 `{ grade, saved: null }`; with a student token 201 `{ grade, saved: { best, bestUnaided, attempts, hints } }` | The server grades with `gradeHomework`; a score is never accepted from the browser. `hintsUsed` (0 to 20) is the hints asked on this attempt. Send `x-student-token` to keep the result for a study class. 401 `unknown_student` for a bad token, 404 `not_found`, 429 (3000 per network per hour) |
| `GET /api/curriculum/{topic}/practice/{practice}/hint?rung=1\|2\|3` | | 200 `{ rung, text }` | The hint ladder: 1 a nudge (keys and listening), 2 a hint (the kind of point and roughly where, no values), 3 a worked step (the exact value). Built from the topic's own facts, never a model; cached for an hour. Also in the package as `hintFor(topic, practice, rung)` for offline use |

**Study classes (teacher and students, optional)**

| Route | Body | Answer | Who |
|---|---|---|---|
| `GET /api/study-classes` | | 200 `{ classes: [{ code, title, open, createdAt, students }] }` | signed-in teacher |
| `POST /api/study-classes` | `{ title }` | 201 `{ code }` | signed-in teacher with a profile (403 `teacher_profile_required`); 30 per hour |
| `GET /api/study-classes/{code}` | | 200 `{ code, title, open, createdAt, students: [{ id, firstName, joinedAt, lastSeenAt, topicsMastered, topics: [{ topicId, title, stage, mastered, of, practice }] }], topics: [{ topicId, title, practising, mastered }] }` | the class's teacher; `topics` shows where the class needs help |
| `PATCH /api/study-classes/{code}` | `{ title?, open? }` | 200 `{ ok: true }` | the class's teacher. A closed class takes no new students; joined students keep practising |
| `DELETE /api/study-classes/{code}` | | 200 `{ deleted }` | the class's teacher; every name and result in it goes too |
| `DELETE /api/study-classes/{code}/students/{id}` | | 200 `{ deleted }` | the class's teacher removes one student and their results |
| `POST /api/study-classes/{code}/join` | `{ firstName }` | 201 `{ token, studentId, classTitle }` | no sign-in. 404 `not_found`, 403 `class_closed`, 409 `class_full` (200 students). Keep `token` in `localStorage` only and send it as `x-student-token`; the server stores only its hash, so a lost token cannot be recovered (join again) |
| `GET /api/study/me` | | 200 `{ firstName, classTitle, topics }` | the student, by `x-student-token`; 404 for an unknown token |
| `DELETE /api/study/me` | | 200 `{ deleted }` | the student leaves the class; their name and results are deleted at once |

- The student's stage is computed from the stored best scores; "studied" is never sent to the server and stays in the browser.
- The teacher's data export (`GET /api/me`) includes `studyClasses`, `studyStudents` and `studyMastery`. A student not seen for 365 days is deleted with their results by the daily cleanup.
- The Data API gives a signed-in teacher read and delete on `study_classes`, `study_students` (never the token hash) and `study_mastery` of their own classes, and update of a class's `title` and `open`. Students and results are written only by the server.
- Accessibility: speak `speakProgress` when a topic opens and after each attempt. Offer "Hint" as a button and a key, and say the rung ("Hint 2 of 3"). A worked step is a choice the student makes, never automatic.

**Accessible tests in a study class (ADR-034)**

| Route | Body | Returns | Who |
|---|---|---|---|
| `GET /api/study-classes/{code}/tests` | | 200 `{ tests: [{ id, title, practiceIds, minutes, extraPct, totalMinutes, open, createdAt, started, finished }] }` | the class's teacher |
| `POST /api/study-classes/{code}/tests` | `{ title, practiceIds (1 to 20 curriculum practice ids), minutes (1 to 180), extraPct? (0 to 200, default 50) }` | 201 `{ id }` | the class's teacher. 400 `unknown_practice` for an unknown or repeated id |
| `GET /api/study-classes/{code}/tests/{id}` | | 200 `{ ...test, items: [{ topicId, practiceId, title, prompt }], students: [{ studentId, firstName, startedAt, finishedAt, done, answered, score, scores }] }` | the class's teacher |
| `PATCH /api/study-classes/{code}/tests/{id}` | `{ title?, open? }` | 200 `{ ok: true }` | the class's teacher. A closed test cannot be started; started attempts run to their deadline |
| `DELETE /api/study-classes/{code}/tests/{id}` | | 200 `{ deleted }` | the class's teacher; every attempt and answer goes too |
| `GET /api/study/tests` | | 200 `{ tests: [{ ...test, status: ready, in_progress, done or closed, deadline, msLeft }] }` | the student, by `x-student-token` |
| `POST /api/study/tests/{id}` | `{ op: "start" }` | 200 `{ test, items: [{ topicId, practiceId, title, prompt, answered }] }` | the student. Fixes the deadline once: base time plus the extra time share. Calling it again resumes. 403 `test_closed` |
| `POST /api/study/tests/{id}` | `{ op: "answer", practiceId, answer }` (the practice answer shape) | 200 `{ answered, of, say }` | the student. Graded by the engine and kept; the score is not returned. A task can be answered again until the deadline. 409 `time_up` or `finished`, 400 `not_in_test` |
| `POST /api/study/tests/{id}` | `{ op: "finish" }` | 200 `{ summary: { answered, of, score, say }, scores }` | the student hands in (or reads the result after time is up) |

- Every answer the server receives up to 30 seconds after the deadline still counts. Unanswered tasks score 0.
- Accessibility: open each task's topic diagram in the explorer, speak the prompt, and speak `spokenTimeLeft(msLeft)` (from `@unseen/curriculum`) on a key and at 10, 5 and 1 minutes left. No hints during a test. Speak `say` after each answer and `summary.say` at the end. Never rely on a visible timer alone.
- Curriculum helpers: `EXAM_LIMITS`, `examItems`, `examDeadline`, `withinTime`, `spokenTimeLeft`, `examSummary`, `topicOfPractice`.
- The teacher's data export includes `studyTests`, `studyTestAttempts` and `studyTestAnswers`. The Data API gives the teacher read and delete on their classes' tests and attempts, read on answers, and update of a test's `title` and `open`; attempts and answers are written only by the server.

### Open standard and "hear this diagram" embed (implemented, ADR-035)

| Route | Returns | Notes |
|---|---|---|
| `GET /schema/tactile-v1.json` | the Tactile JSON v1 JSON Schema (draft 2020-12) | any origin may read it; cached for an hour |
| `/embed#doc=<text>`, `/embed?preset=<id>`, `/embed?topic=<id>` | a small player page | the only page any site may frame. It calls no API and stores nothing. "Play the whole curve", then "Explore with the keyboard" (the same keys as Explore) and the touch pad |

- `@unseen/tactile-schema`: `encodeDocForUrl`, `decodeDocFromUrl` (never throws; refuses damaged or oversized text), `embedUrl`, `embedCode`, `SHARE_MAX_CHARS`, `type EmbedSource`.
- `@unseen/engine`: `curvePoints(doc, elementId?, n?)` gives points along a function curve for a sweep (the challenge uses it too).
- Explore has a "Copy embed code" button (`app/_preview/EmbedButton.tsx`, temporary UI): a preset or topic gives a short link, any other diagram goes in the fragment.
- Every other page keeps `frame-ancestors 'none'` and `X-Frame-Options: DENY`.

### 3D surfaces (implemented, ADR-036)

- `@unseen/engine`: `buildSurface({ expr, x?, y?, n? })` returns `{ ok: true, surface }` or `{ ok: false, error }` (never throws; only x and y allowed). `Surface` has `n`, `xs`, `ys`, `z[j][i]` (null where undefined), `zMin`, `zMax`, `highest`, `lowest`, `point(i, j)`, `tone(i, j, cfg)`, `rowTones(j, cfg)`, `columnTones(i, cfg)`, `shape()`, `uphill(i, j)`, `describePoint(i, j)`, `describe()`, `nearest(x, y)` and `table()`. Also `SURFACE_PRESETS` and `SURFACE_LIMITS`.
- Page `/reference/surface` (temporary UI). Keys: arrows move, Enter where am I and uphill, R row, C column, D describe, H highest, L lowest, ? keys, Escape stop. Voice: "open surfaces" (route id `surface`).
- No API route and no schema change.

### Page to lesson (implemented, ADR-037)

- `POST /api/ai/page` with `{ imageKey }` (from `/api/uploads`). Streamed like the job steps: HTTP 200, a failure carries `error` and `httpStatus` (429 rate limited, 503 budget, 404 image, 502 or 504 model). Success: `{ lesson: PageLesson, dropped }`. Counts against `UNSEEN_AI_JOBS_PER_DAY`. Nothing is stored.
- `@unseen/curriculum`: `PageReading` and `PageBlock` (zod), `PAGE_LIMITS`, `buildPageLesson(reading)` and `diagramHint(description, where?)`. `PageLesson` is `{ title, steps: LessonStep[], diagrams: { description, where?, hint }[], practice: { topicId, title, question } | null, skippedDiagrams }`.
- A diagram is converted with the usual job: `POST /api/ai/jobs` with the same `imageKey` and `hint` from `lesson.diagrams[i]`, then `/extract` and `/check`. Open it with `/reference/explore?job=<id>`; the practice with `/reference/explore?topic=<topicId>`.
- Client helpers in `app/reference/photo/pipeline.ts`: `uploadImage(file)` and `convert(imageKey, hint, onProgress)`, shared by the Photo and Page lesson pages.
- Page `/reference/page-lesson` (temporary UI): Read the page, then Previous, Repeat and Next speak one part at a time. Voice: "open textbook page" (route id `page`).

### Offline mode (implemented, ADR-038)

- `public/sw.js` is registered by `app/OfflineSupport.tsx` (in the root layout, production builds only). It saves the pages listed in `PAGES` and their static files; add a page there only if it works with no API. `/api` is never cached.
- `app/OfflineSupport.tsx` renders the offline notice in a `role="status"` region (class `offline-banner`) outside `main`.
- `/offline` lists what works without a connection. Any new feature that needs the server must fail with a plain spoken message when `navigator.onLine` is false.
- Equation to Tactile calls `docFromEquations` and `verifyTactileDoc` in the browser when offline; online it still uses `POST /api/diagrams/from-equation`.

### Urdu speech (implemented, ADR-039)

- `@unseen/engine` exports `toUrdu(text)`, `speechFor(text, language?)` (returns `{ text, spokenText, lang, voice }`), `urduVoice()`, `preferredSpeechLanguage()`, `SPEECH_LANGUAGES` and `SPEECH_LANGUAGE_KEY`.
- `SpeechBridge` speaks the chosen language when its `lang` option is unset. Live regions get the Urdu text and `lang="ur"`. Pass `lang` to force a language.
- Any speech that does not go through `SpeechBridge` should use `speechFor` so it follows the choice.
- `VoiceSettings.speechLanguage` is `"en"` or `"ur"`; saving it also writes `SPEECH_LANGUAGE_KEY`. The voice actions `setVoice` with `change: "urdu"` or `"english"` switch it.
- New engine phrases that are spoken often should get a template in `urdu.ts` with a test.

### Braille line (implemented, ADR-040)

- `@unseen/braille` exports `brailleGraph(samples, { cells?, yMin?, yMax?, cursor? })`: one line of Unicode 8-dot Braille, 2 samples per cell, 4 heights, cursor column filled, gaps left empty.
- `Explorer.sampleCurve(count)` returns `{ label, ys, cursor, yMin, yMax }` for the traced curve (or the first one), or `null` when the diagram has no curve.
- `app/_preview/BrailleLine.tsx` renders it under the heading "Braille line" with a cells selector (`localStorage` key `unseen.brailleCells`). Keep it out of live regions so it is never spoken.

### LTI 1.3 launch (implemented, ADR-041)

- `GET` or `POST /api/lti/login` with `iss`, `login_hint`, optional `client_id` and `lti_message_hint`: `302` to the platform's authorization endpoint, sets the `unseen_lti` cookie. `400` with plain text when the platform is not registered.
- `POST /api/lti/launch` with form fields `id_token` and `state`: `303` to the linked page on this site, or `400` with plain text. Nothing is stored.
- Platforms come from the `LTI_PLATFORMS` variable; setup steps for teachers and admins are in `docs/LTI.md`.

### Flagship site foundation (implemented, ADR-042)

- `StageProvider` (`components/stage/Stage.tsx`) wraps the site in `app/(site)/layout.tsx`; `useStage()` gives `{ tier, reducedMotion, demote }`.
- `<StageView fallback={...}>` draws a scene into a DOM box; the fallback shows on tier 0 and before the device is measured. Put scenes inside it, never a second `<Canvas>`.
- `buildPlate(doc, params?)` and `pointOnPlate(plate, doc, at)` (`scenes/world/plate.ts`) give the printable relief as a `BufferGeometry` and place a diagram point on it.
- `@unseen/braille`: `layoutTactile(...).plot` (plot rectangle in mm) and `pointOnPage(layout, space, at)`.
- `/world` is the first page of the flagship site. `npm run e2e` runs the browser tests (build first).
- `<DiagramStage doc params cursor tone trail marks height>` (ADR-044) shows any document as its relief plate with the tone made visible; pass the explorer's `tone` events in a ref. Used by Explore and the challenge reveal; the reference layout wraps pages in `StageProvider`.
- 3D loads late (ADR-045): a `StageView` shows its `fallback` (server rendered) until the canvas is live; pass a cheap still picture such as `<PlateFallback doc>`. Import scenes with `next/dynamic` and `ssr:false` so Three.js stays out of the first load. `<WorldSound active count>` is the opt-in station earcon.
- `/` is the home page (ADR-043): `STATIONS` and `cameraFor` in `scenes/world/stations.ts`, the scene in `scenes/world/World.tsx` (`active` station, `still` for reduced motion) and `JudgeTour` in `components/tour/JudgeTour.tsx`.

### SDK (planned shape)

```ts
const unseen = createUnseenClient();
await unseen.diagrams.fromPhoto(file, { onStep });        // AI pipeline with progress
await unseen.classrooms.join("482913", { onParam });       // live updates
await unseen.homework.submit(assignmentId, doc, actionLog);
```

## 3. Accessibility contract (non-negotiable)

Unseen is a product for blind users. A beautiful UI that a screen reader cannot use is a failed feature.

1. Every action works with the keyboard alone. Visible focus at all times.
2. 3D canvases are decorative: `aria-hidden="true"` plus a text equivalent provided by the engine.
3. Never convey information only by color, motion or position.
4. Respect `prefers-reduced-motion` and `prefers-contrast`. Shaders must have a static fallback.
5. Do not steal focus or announce things yourself; the engine owns the ARIA live region.
6. Blindfold mode means a truly black screen with nothing that reveals the answer.
7. Test every PR with NVDA (Windows) or VoiceOver (Mac and iOS) and keyboard only. Write how you tested in the PR.
8. Target WCAG 2.2 AA minimum.

## 4. Performance budget

- Landing page interactive in under 2 seconds on a mid laptop. Lazy-load Three.js scenes after first paint.
- Audio timing has priority: never block the main thread for more than 50 ms while the engine is running.

## 5. Asking for something

Need a new API field, event or command? Open a GitHub issue labeled `contract` describing the user story. The core team updates the package and this file.

### Data API (browser, row level security)

Create the client with `backend()` from `lib/backend.ts` (it sets `sessionStore: "cookie"` so server routes see the sign-in). Sign in with `backend().auth.signIn.email`.

| Table | Signed out | Signed-in teacher |
|---|---|---|
| `diagrams` | read published | read published and own; insert, update and delete own (needs a `teachers` row). Publishing needs `verification = teacher_verified`. Search: `.textSearch("search", q, { type: "websearch", config: "english" })` |
| `teachers` | none | read, insert and update own profile |
| `assignments` | none | read, update (`title`, `open`, `due_at`) and delete own; create through `POST /api/assignments` |
| `submissions` | none | read and delete those on own assignments; students submit through the API |

### Braille and 3D print (implemented)

Everything runs in the browser (ADR-008); no API call.

```ts
import { layoutTactile, pageToSvg, pagesToPdf, ueb, nemeth, mathBraille } from "@unseen/braille";
import { pageToStl } from "@unseen/relief";

const sheet = layoutTactile(doc, { paper: "letter", math: "nemeth", printText: true, params });
pageToSvg(sheet.graphic, { description });   // string, real size in mm
pagesToPdf(sheet.pages);                     // Uint8Array: graphic page plus key pages
sheet.key;                                   // [{ key, print, braille }] for an on-screen key

const relief = pageToStl(layoutTactile(doc, { paper: "print-small", printText: false, params }).graphic);
relief.bytes;                                // binary STL (ArrayBuffer), relief.sizeMm, relief.triangles
```

- Papers: `letter`, `a4` (swell paper and embossers, landscape), `print-small` (170 by 130 mm, fits a 180 mm bed), `print-large` (240 by 180 mm).
- Math codes: `nemeth` (default) or `ueb`. Words are always uncontracted UEB. `ueb(text)`, `nemeth(parseExpr(src))` and `mathBraille(src, code)` return Unicode Braille for on-screen or refreshable display use.
- Pass the live `params` so the copy matches what the student hears; the key shows the equation with those values put in.
- Reference UI: `app/_preview/TouchExport.tsx` on the Explore page.

### Temporary preview UI (replace freely)

A plain, clean website for human testing until the flagship 3D interface lands. It only wraps and decorates; it changes no API, engine call or accessibility behaviour.

| Piece | Where | How to replace |
|---|---|---|
| Top navigation, per-page guidance box, footer | `app/_preview/PreviewShell.tsx`, `app/_preview/nav.ts` | Delete `app/reference/layout.tsx` and stop importing `PreviewShell` |
| 2D drawing of any Tactile document (grid, functions, curves, polygons, circuits, landmarks, live params, cursor ring, reveal trail and marks) | `app/_preview/DiagramCanvas.tsx` | Now only the no-WebGL fallback of `DiagramStage` (ADR-044) |
| "Make a touch copy" panel (preview image, Nemeth or UEB, paper, PDF, SVG and STL downloads) | `app/_preview/TouchExport.tsx` | Keep the calls from the section above; restyle freely |
| "Guided audio tour" panel (play, pause, previous, next, stop; voice from settings) | `app/_preview/TourPlayer.tsx` | Keep the `POST /api/tours` call and the browser voice fallback; restyle freely |
| Impact Dashboard tiles and bar charts | `app/reference/impact/ImpactClient.tsx` | Keep `GET /api/impact`, the tables and Hear this chart; restyle freely |
| Speak a command button, V key, self-voicing | `app/_preview/VoiceControl.tsx` | Keep the voice contract above (whitelist, `unseen:voice` event, push to talk only); restyle freely |
| Touch area and large buttons (Left, Right, key points, Next curve, Where am I; Lock in the challenge) | `app/_preview/TouchPad.tsx` | Keep the touch contract above (finger to `moveTo`, buttons to commands, `onTouch` for `inputKind`); restyle freely |
| "Ask the tutor" panel (question, quick questions, dictation, conversation) | `app/_preview/TutorPanel.tsx` | Keep `POST /api/tutor` and the spoken answers; restyle freely |
| Voice settings page (narrator, language, gender and accent filters, Try, style, speed) | `app/reference/voice/VoiceClient.tsx` | Keep `useVoiceSettings` and `POST /api/voices/sample`; restyle freely |
| Styles, all scoped under `.pv-root` | `app/_preview/preview.css` | Deleted with the folder |

Deleting `app/_preview/` and `app/reference/layout.tsx`, and removing the three `DiagramCanvas` imports (`explore`, `photo`, `equation` clients), leaves every feature working. The drawing is decorative: its `aria-label` says everything is also available by sound, and no task depends on it.

New page and URL contracts that stay after the swap:

- `/reference/equation`: Equation to Tactile with the verification report (calls `POST /api/diagrams/from-equation`).
- `/reference/explore?preset=<doc id>` opens an example from the preset library.
- `/reference/explore?local=1` opens a document handed over in `sessionStorage` under `LOCAL_DOC_KEY` (`app/reference/localDoc.ts`).

## 6. Changelog

- 2026-12-07: first draft of ownership, imports and accessibility contract.
- 2026-12-07: `@unseen/engine` implemented (explorer, audio, haptics, speech, keymap, Blindfold Challenge). `POST /api/challenge/runs` and `GET /api/challenge/runs` (stats). Reference client at `/reference/challenge`.
- 2026-12-07: app lives at the repo root (ADR-011). `@unseen/tactile-schema` v1 is implemented with fixtures `parabola`, `sineCosine` and `parallelResistors` (`@unseen/tactile-schema/fixtures`). `GET /api/health` is live.
- 2026-12-07: `preview` is live. Photo to Tactile API (`/api/uploads`, `/api/ai/jobs/**`), Equation to Tactile (`/api/diagrams/from-equation`), engine `docFromEquations`, `verifyTactileDoc` and review question helpers. Reference clients `/reference/explore` (loads `?job=<id>`) and `/reference/photo`. Security headers with a CSP that allows `*.amazonaws.com` and `*.amplify.app` in `connect-src`.
- 2026-12-07: seven category preset library, circuit solver, geometry, chart and tree builders, sound library and legend. `GET /api/diagrams/presets`.
- 2026-12-07: Phase 4. Teacher sign-in, Data API tables `teachers`, `diagrams`, `assignments`, `submissions` with RLS. Homework API (`/api/assignments/**`) and engine homework exports. Reference pages `/reference/teacher`, `/reference/library`, `/reference/homework`; explore loads `?diagram=<id>`.
- 2026-12-07: Temporary preview UI (landing page, top navigation, per-page guidance, 2D diagram canvas) and `/reference/equation`. Explore accepts `?preset=<id>` and `?local=1`. See "Temporary preview UI" above.
- 2026-12-08: Phase 5 Live Inclusive Classroom. `/api/classrooms/**`, AppSync Events `class` namespace with the channel lock (WA-1), `lib/classroomProtocol.ts`, `lib/liveChannel.ts`, teacher "Live class" section and `/reference/join`.
- 2026-12-08: Live Classroom latency. Parallel lookup and rate limit, parallel snapshot write and publish, 30 second session cache on `PATCH /api/classrooms/{code}`, leading-edge slider throttle, `Server-Timing` header.
- 2026-12-08: Phase 6 touch copies. New packages `@unseen/braille` (UEB, Nemeth, `layoutTactile`, `pageToSvg`, `pagesToPdf`) and `@unseen/relief` (`pageToStl`). `@unseen/engine` now exports `parseExpr` and `ExprNode`. Explore page has a "Make a touch copy" panel.
- 2026-12-08: Polly guided audio tours. `POST /api/tours`, engine `buildTour` and `speakable`, Explore page "Guided audio tour" panel.
- 2026-12-08: Impact Dashboard. `GET /api/impact`, `POST /api/impact/touch-copies`, page `/reference/impact`; touch copy downloads now send a count beacon.
- 2026-12-08: Photo to Tactile model fallback (WA-3) and per call logs (WA-4). A job read by a fallback model is capped at `medium` and its report has a `model.fallback` warning; show it like any other warning.
- 2026-12-08: AI Tutor. `POST /api/tutor`, Explore page "Ask the tutor" panel. Tours and tutor share the trusted source loader (`server/sources.ts`).
- 2026-12-08: Photo to Tactile spoken text check (WA-2). New report checks `spoken.filtered`, `spoken.unchecked` (warn) and `spoken.masked` (pass); show them like any other check.
- 2026-12-08: Voice catalog (ADR-021). 22 English Polly voices in 8 accents and 8 speaking styles. `GET /api/voices`, `POST /api/voices/sample`, page `/reference/voice`. `POST /api/tours` takes `style` and a numeric `speed` (was `normal` or `slow`); `POST /api/tutor` takes `voice` and returns `audioUrl`. `server/tours.ts` is now `server/speech.ts`.
- 2026-12-08: Blindfold Reveal. `ChallengeResult.trail`, `BlindfoldChallenge.targetCurve`, `pathTones`, `describeTrail`, `TRAIL_LIMIT`, `AudioRenderer.playPath`. `DiagramCanvas` takes `trail` and `marks`. The voice catalog is feature F33 (F28 is WebHID Braille).
- 2026-12-09: Touch and phone exploration (F35). `TouchPad` on Explore and the challenge. `BlindfoldChallenge.command` (refuses landmark jumps and the description, which used to let L skip to the answer). `Explorer.announce`.
- 2026-12-10: Assistant test set (`tools/eval/assistant`, `npm run eval:assistant`): 100 sentences, 100 right with the live model, 69 with no model. The grammar now opens a lesson from a bare phrase only when it has at most 3 words and names no tool ("hear an equation" goes to the model).
- 2026-12-10: Assistant memory and voice changes (ADR-030). `/api/assistant` takes `memory`, outcome `no_memory`. Voice action `setVoice`; engine `applyVoiceChange`, `VOICE_CHANGES`, `memoryIntent`, `rememberTopic`, `cleanMemory`, `spokenList`.
- 2026-12-10: Ask the diagram (ADR-029). Engine `answerExactly` and `normalizeQuestion`; `/api/assistant` answers with `via: "engine"`.
- 2026-12-10: Personal assistant (ADR-028). `POST /api/assistant`; `ASSISTANT_TOOLS`, `ASSISTANT_HELP` and `toolForAction` in the engine.
- 2026-12-09: Voice control and self-voicing (F36, ADR-022). `parseVoiceCommand`, `VOICE_ROUTES`, `isVoiceAction` and friends in the engine. `POST /api/voice-intent`, `POST /api/voices/page`. `VoiceSettings.selfVoicing`. `useVoiceActions` hook and the `unseen:voice` event.
- 2026-12-09: Speech marks and privacy (ADR-023, ADR-024). Tour steps get `marksUrl`, the answer gets `exactMarks`; engine `parsePollyMarks`, `estimateWordMarks`, `wordAt`, `SpeechMark`. New `GET /api/me`, `DELETE /api/me`, `DELETE /api/classrooms/{code}`, `DELETE /api/assignments/{code}/submissions`. Page `/privacy`. `/api/health` reports `maintenance` (daily retention cleanup and tour pre-warm).
- 2026-12-09: Structured curriculum (F39, ADR-025). New package `@unseen/curriculum` (50 topics). `GET /api/curriculum`, `GET /api/curriculum?q=`, `GET /api/curriculum/{topic}`. Tour and tutor source `{ kind: "topic", id }`. Voice action `openTopic`; `parseVoiceCommand` takes `{ resolveTopic }` and `isVoiceAction` takes `isTopic`. Explore opens a lesson with `?topic=<id>`.
- 2026-12-09: Study, practice and mastery (F40, ADR-026). Package `@unseen/curriculum` adds the mastery helpers, `createProgressStore`, `hintFor`, `answerPhrases`, `givesAnswerAway` and `practiceById`. New `POST /api/curriculum/{topic}/practice/{practice}`, `GET .../hint?rung=`, `/api/study-classes/**` and `/api/study/me`. `POST /api/tutor` takes `practice: { id, rung }` and can answer with outcome `withheld`. `GET /api/me` includes the study class data. Tables `study_classes`, `study_students`, `study_mastery`.
- 2026-12-10: Circuit and geometry repair (Phase 8 M4, ADR-027). Engine `processTactileDoc`, `repairTactileDoc`, `extractValue` and the `repair.*` report checks. Golden set in `tools/eval` (`npm run eval`).
- 2026-12-10: Curve fit repair (ADR-031). A traced graph curve that closely follows a line, parabola, exponential or sine wave with simple numbers becomes an exact `function` element; report check `repair.curve.<id>`. Engine `fitCurve`, `MIN_FIT_POINTS`, `CurveFit`, `CurveFamily`, `CurveFitOptions`.
- 2026-12-10: Draw by ear (ADR-032). Voice action `build` and assistant tool `build`; outcome `not_built`. Engine `parseBuild`, `buildDoc`, `spokenToExpr`, `isBuildSpec`, `BUILD_LIMITS`, `BuildSpec`, `BuildResult`. `LOCAL_DOC_EVENT` in `app/reference/localDoc.ts`.
- 2026-12-10: Personal sound profile (ADR-033). Voice action `setSound` (also chosen by the model); `Explorer.setSonify`. Engine `SoundProfile`, `SOUND_CHANGES`, `applySoundChange`, `sonifyFor`, `sweepSeconds`, `cleanSoundProfile`, `describeSoundProfile`, `soundChange`. Client `app/_preview/soundProfile.ts`.
- 2026-12-10: Accessible tests in study classes (ADR-034). Teacher routes `/api/study-classes/{code}/tests` and `/tests/{id}`; student routes `GET /api/study/tests` and `POST /api/study/tests/{id}` (`start`, `answer`, `finish`). Curriculum `EXAM_LIMITS`, `examItems`, `examDeadline`, `withinTime`, `spokenTimeLeft`, `examSummary`, `topicOfPractice`. Tables `study_tests`, `study_test_attempts`, `study_test_answers`.
- 2026-12-10: Open standard and embed (ADR-035). `GET /schema/tactile-v1.json`, the `/embed` player page, `encodeDocForUrl`, `decodeDocFromUrl`, `embedUrl`, `embedCode`, `SHARE_MAX_CHARS` in `@unseen/tactile-schema`, `curvePoints` in `@unseen/engine`.
- 2026-12-10: 3D surfaces (ADR-036). `buildSurface`, `Surface`, `SURFACE_PRESETS`, `SURFACE_LIMITS` in `@unseen/engine`; the `/reference/surface` page; voice route `surface`.
- 2026-12-10: Page to lesson (ADR-037). `POST /api/ai/page`; `PageReading`, `buildPageLesson`, `diagramHint`, `PAGE_LIMITS` in `@unseen/curriculum`; `/reference/page-lesson`; voice route `page`; Photo helpers moved to `app/reference/photo/pipeline.ts`.
- 2026-12-10: Offline mode (ADR-038). `public/sw.js`, `app/OfflineSupport.tsx`, the `/offline` page; Equation builds locally when offline.
- 2026-12-10: Urdu speech (ADR-039). `toUrdu`, `speechFor`, `VoiceSettings.speechLanguage`, voice changes `urdu` and `english`.
- 2026-12-10: Braille line for refreshable displays (ADR-040). `brailleGraph`, `Explorer.sampleCurve`, `BrailleLine`.
- 2026-12-10: LTI 1.3 launch (ADR-041). `/api/lti/login`, `/api/lti/launch`, `LTI_PLATFORMS`.
- 2026-12-13: Flagship site foundation (ADR-042). Ownership now with the core team; `layoutTactile().plot`, `pointOnPage`, `StageProvider`, `StageView`, `buildPlate`, `/world`, `npm run e2e`.
- 2026-12-13: Home page as a tactile STEM world (ADR-043). The preview landing (`app/page.tsx`, `LandingPreview`) was removed.
- 2026-12-13: Explore and the challenge reveal on the 3D relief plate (ADR-044). `DiagramStage`, `DiagramScene`; `pointOnPlate` clamps to the plot.
- 2026-12-13: Flagship site polish (ADR-045). 3D lazy and gated, `PlateFallback`, `WorldSound`, forced colours use tier 0, `tests/e2e/a11y.spec.ts`.
- 2026-12-13: Studio rig and PBR materials (ADR-046): `scenes/studio/StudioRig.tsx` (`OBSIDIAN`, `AMBER`, `CYAN`), `scenes/studio/materials.ts` (`CERAMIC`, `ANODIZED`, `BRUSHED`, `microRoughness`), `injectTouchLight` replaces the touch light shader pair; `StageProvider` takes an optional `className`.
- 2026-12-13: Acoustic shaders (ADR-047): `ReliefPlate` takes an optional `tone` ref; `scenes/world/acoustics.ts` (`pitchOf`, `pitchFromY`, `slopeOf`); `shaders/acousticRing.ts`; `PlateCamera` shared.
- 2026-12-14: Post-processing (ADR-048): `StageViewPort` takes `box` (the view's element) and loads `components/stage/ViewEffects.tsx` on tier 2 only. New dependencies `postprocessing`, `@fontsource-variable/space-grotesk` and `@fontsource-variable/jetbrains-mono`.
- 2026-12-14: Camera rail (ADR-049): `World` takes optional `progress` (a ref, -1 over the hero, 0 to 4 through the stations) and `telemetry` (called with `{ hz, x, y, slope }`); `scenes/world/stations.ts` adds `railT` and `scrollProgress`.
- 2026-12-14: Editorial HUD (ADR-050): `components/hud/StageHud.tsx` (`active`, `titles`, `register`, optional `label` and `title`; decorative, `aria-hidden`) and `hudNumber`; `components/motion/Magnetic.tsx` (mark elements with `data-magnetic`); shared classes `eyebrow`, `display`, `lede`, `btn btn-primary`, `btn btn-ghost`; site footer in the (site) layout.
- 2026-12-14: Production is live at https://unseen.amplify.app with its own guardrail, model chains, daily AI budget and a 12 hour health ping (`unseen-ops-production`). The API is the same on both environments.
- 2026-12-15: Learn pages (ADR-051): `/learn`, `/learn/<topic>`, `/learn/class` and `/learn/class/test/<id>`; `components/learn/` (`TaskRunner`, `StudyClassesPanel`, `learner` with `useProgress`, `progressStore`, `useMembership`, `saveMembership`, `studentToken`, and `clock`). `@unseen/curriculum` exports `PROGRESS_KEY` and the light subpaths `@unseen/curriculum/mastery`, `/hints` and `/types` (use them in client components; the root builds all 50 diagrams on import). `VOICE_ROUTES` adds `learn` and `myclass`, and `openTopic` now goes to `/learn/<id>`. No API change.
- 2026-12-15: Walk mode (F19, ADR-052). `ExplorerMode` adds `"walk"`; `Command` adds `{ type: "walk", step: "next" | "prev" | "follow" | "back" }`; `Explorer.walkable`. Arrow keys need no change in a UI: `keyToAction` already sends move and next or previous element, which walk mode reads as choose, follow and back. New exports `GraphWalk`, `canWalk`, `docFromFlowchart`, `flowchartProblems`, `flowStepName`. Voice "walk mode". A diagram of nodes and edges now starts in walk mode: pass `{ mode: "free" }` for the old behaviour. Tactile layouts draw no axes for node and edge diagrams. Curriculum: 53 topics.
- 2026-12-15: Science (F31, ADR-053). New engine exports `docFromMolecule`, `moleculeProblems`, `moleculeFacts`, `hillFormula`, `speakFormula`, `vsepr`, `docFromLayers`, `docFromContours`, `contourLines`, `peaksAndPasses`. `PresetCategory` adds `"science"`; `SURFACE_PRESETS` adds `hills`. Curriculum `SubjectId` adds `chemistry`, `biology` and `geography` (60 topics). `GraphWalk.isChain`. Relief: `simplifyLine` keeps closed rings.
- 2026-12-15: Textbook to audio book (F30, ADR-054). Page `/book`. `@unseen/curriculum/book` exports `BOOK_LIMITS`, `parsePageRange`, `runQueue`, `bookProgress`, `bookToHtml`, `bookToText` and the types `Book` and `BookPage`; subpath `@unseen/curriculum/page` for the `PageLesson` type. Voice route `book`. New dependency `pdfjs-dist` (browser only, loaded on the page). No API change: each page uses `POST /api/ai/page`.
- 2026-12-15: Five speech languages (F27, ADR-055). `SpeechLanguage` is now `"en" | "ur" | "hi" | "ar" | "es" | "fr"`. New engine exports `translateSpeech`, `speechVoice`, `isSpeechLanguage`, `LANGUAGE_PACKS`, `LanguagePack` and `languageOfChange`; `SPEECH_LANGUAGES` entries gain `name` and `native`; `speechFor` returns `code`, the language actually used (a live region's `lang`). `VoiceChange` adds `hindi`, `arabic`, `spanish` and `french`. `toUrdu` and `urduVoice` stay.
- 2026-12-15: Braille displays over WebHID (F28, ADR-056). `@unseen/braille` exports `BRAILLE_PAGE`, `BRAILLE_USAGE`, `brailleLayout`, `isBrailleCollection`, `cellBytes`, `outputReport`, `readInput`, `displayAction`, `routerToX` and the types `BrailleLayout`, `DisplayAction`, `HidCollection`, `HidItem` and `HidReport`. `Explorer.sampleCurve` also returns `xMin` and `xMax`. Browser helper `app/_preview/brailleDisplay.ts` (`canUseHid`, `connectBrailleDisplay`).
- 2026-12-15: Device presets (F32, ADR-057). `@unseen/braille` exports `DEVICE_PRESETS`, `toAsciiBraille`, `keyToBrf`, `brfPageSize`, `presetBrfSize` and the types `DevicePreset` and `DeviceKind`. `@unseen/relief` exports `PRINTER_PRESETS`, `snapHeights`, `presetHeights`, `slicerConfig` and `PrinterPreset`. The touch copy panel has "My device" and "My 3D printer".
- 2026-12-15: Blind Persona Simulator (F20, ADR-058). `npm run sim` (on demand, needs AWS credentials and a running site). Accessibility contract it relies on: every control has a role and a name, live regions announce results, and a page never stays silent after a key the student is likely to press. Explore now announces how to start when arrows are pressed before the lab starts; the book page states its 30 page limit up front.
- 2026-12-15: Urdu voice commands (ADR-059). `parseVoiceCommand` accepts Urdu script and Roman Urdu. New engine exports `fromUrdu`, `normalizeUrdu`, `hasUrduScript` and `VOICE_HELP_URDU`. With Urdu chosen, `VoiceControl` listens with `ur-PK` and three alternatives.
- 2026-12-15: Tours saved for offline (F26, ADR-060). `components/offline/tourCache.ts` exports `AUDIO_CACHE`, `tourKey`, `saveTour`, `loadTour`, `stepAudio`, `listTours`, `removeTour`, `spokenSize` and the types `SavedTour` and `SavedStep`. `TourPlayer` shows "Save this tour for offline" and plays the saved copy when offline. No API change.
- 2026-12-16: "Your data" on the teacher page (F38). `components/privacy/YourData.tsx` calls `GET /api/me` (download as JSON) and `DELETE /api/me` with `{ "confirm": "delete my account" }` after the teacher types those words. No API change.
- 2026-12-16: Tutor in the student's language (ADR-061). `POST /api/tutor` takes an optional `language` (`en`, `ur`, `hi`, `ar`, `es`, `fr`) and returns `language`, the language of `answer`; speak it with that language. No natural voice audio for a non-English answer. New server variable `UNSEEN_GUARDRAIL_TIER` (`CLASSIC` or `STANDARD`). `TutorPanel` sends the chosen speech language.
- 2026-12-16: Assistant and voice replies in Urdu (ADR-062). Engine exports `ASSISTANT_LINES`, `ASSISTANT_HELP_URDU`, `URDU_PAGE_NAMES`, `URDU_REPLIES` and `urduReply`; `LanguagePack` has an optional `replies`. `translateSpeech(text, "ur")` now turns these replies into Urdu. No API change.
- 2026-12-16: `POST /api/assistant` takes an optional `language` and passes it to the tutor (ADR-061); `VoiceControl` sends the chosen speech language.
- 2026-12-16: Urdu topic search (ADR-063). `@unseen/curriculum` exports `urduToSearch`; `matchTopics` and `matchTopic` accept Urdu. `@unseen/engine` exports `urduTeachTopic`; `parseVoiceCommand` opens a lesson from "X پڑھاؤ" through `resolveTopic`.
- 2026-12-16: Offline level save (ADR-064). `components/offline/SaveLevel.tsx` on /learn; helpers in `components/offline/levelOffline.ts`. The offline worker takes `{ type: "save-pages" | "remove-pages", paths }` on a `MessageChannel` port and replies `progress`, `done` (with `bytes`) or `removed`. Only `/learn` paths are accepted. No API change.
