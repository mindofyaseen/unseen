# Unseen System Architecture

Status: v1 draft (2026-12-07). Owner: core team (backend, AI, data). Every decision here has a matching entry in [DECISIONS.md](DECISIONS.md).

This document was written after loading the `aws-amplify`, `aws-serverless` and `amazon-bedrock` skills from Agent Toolkit for AWS. Platform facts below come from those skills, not from memory.

## 1. Goals that shape the design

1. **Judge-proof first impression.** The Blindfold Challenge must work in under 2 seconds on any laptop with no login, no backend call and no microphone or camera prompt.
2. **Audio carries everything.** Haptics are a bonus layer. Laptops and iPhones have no Web Vibration API, so no task may depend on vibration.
3. **Trustworthy AI.** A blind student cannot see when the AI is wrong, so every AI output passes deterministic checks, a cross-model verifier and (for the public library) a human teacher.
4. **Headless core, separate UI.** All logic lives in UI-agnostic packages. The 3D frontend only renders state and forwards input. Backend and frontend teams never edit the same files.
5. **Built from AWS parts.** Amplify Gen 3 at the center, with Bedrock, AppSync Events, Polly, S3, EventBridge Scheduler and CloudWatch around it, so the product reads as an AWS showcase.
6. **Cheap and capped.** $0 Amplify Basic plan. Every paid call (Bedrock, Polly) is cached, rate limited and behind a budget circuit breaker.
7. **Built for 2028.** One versioned data contract (Tactile JSON) so new subjects, languages, devices and LMS integrations plug in without rewrites.

## 2. Platform facts that constrain us (Amplify Gen 3)

| Fact | Consequence for Unseen |
|---|---|
| Backend = managed Postgres + Better Auth + Data API (PostgREST). Row level security on by default. | All app data lives in Postgres with RLS policies in migrations. |
| No WebSockets, no realtime subscriptions on Amplify Hosting (handshake gets `400`). | Live Classroom uses **AWS AppSync Events** for realtime, with Postgres polling as fallback. |
| No serverless functions, cron or scheduled jobs inside the backend. Server code runs in the Next.js server (route handlers). | Server logic lives in Next.js route handlers. Scheduled work runs outside the app (EventBridge Scheduler). |
| Server function timeout is 60 seconds (middleware 10 seconds). Request body max 6 MB. Responses stream with no size cap. | AI pipeline is split into short idempotent steps (each under 45 seconds). Images upload straight to S3 with presigned URLs, never through the server. |
| First-party integrations: `bedrock`, `s3`, `dsql`. Anything else is a `custom` integration, which needs `full` role-permissions mode. | We create a **least-privilege IAM role first**, then the app in `full` mode on that role, so the app never holds `PowerUserAccess`. |
| Free plan pauses a backend unused for 7 days and also on hitting the monthly BCU-hour limit. | A daily health ping from EventBridge Scheduler keeps it warm during judging. Static demo content never needs the backend. |
| Separate `preview` and `production` environments, each with its own database branch. | Test data never touches production. Production deploys need explicit human approval. |
| Local backend needs Docker or Finch. | Docker Desktop (or Finch) must be installed before backend work starts. |

## 3. High-level architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (any laptop or phone)"]
    UI["3D / visual UI<br/>(teammate: Next.js, Three.js, GLSL)"]
    ENG["@unseen/engine<br/>sonification, haptics,<br/>navigation, speech"]
    SDK["@unseen/sdk<br/>API + realtime client"]
    UI <--> ENG
    UI <--> SDK
  end

  subgraph Amplify["AWS Amplify Gen 3 (Basic plan)"]
    HOST["Hosting + CDN + managed WAF<br/>static Blindfold assets"]
    API["Next.js route handlers<br/>/api/* (core team)"]
    PG[("Postgres<br/>RLS + Data API")]
    AUTH["Better Auth<br/>teachers, students"]
  end

  subgraph AWS["Other AWS services"]
    BR["Amazon Bedrock<br/>Qwen3-VL extract<br/>Nova 2 Lite review + tutor<br/>Guardrails"]
    S3[("Amazon S3<br/>uploads, SVG, STL, audio")]
    POLLY["Amazon Polly<br/>neural narration"]
    EV["AWS AppSync Events<br/>classroom pub/sub"]
    SCHED["EventBridge Scheduler<br/>+ tiny Lambda pinger"]
    CW["CloudWatch logs, alarms<br/>+ AWS Budgets"]
  end

  Browser -->|HTTPS| HOST
  SDK -->|REST| API
  SDK -->|Data API, RLS| PG
  SDK -->|WebSocket subscribe| EV
  SDK -->|presigned PUT/GET| S3
  API --> AUTH
  API --> PG
  API --> BR
  API --> S3
  API --> POLLY
  API -->|publish, IAM signed| EV
  SCHED -->|GET /api/health| API
  API -.-> CW
```

## 4. Components

### 4.1 Client packages (run in the browser, owned by core team)

| Package | Responsibility |
|---|---|
| `@unseen/tactile-schema` | The single data contract. Zod schema, TypeScript types and exported JSON Schema for Tactile JSON v1. See [TACTILE_SCHEMA.md](TACTILE_SCHEMA.md). |
| `@unseen/engine` | Headless runtime that turns a Tactile document into an explorable experience: cursor model, landmark navigation, sonification (Web Audio), haptics (Vibration API, Gamepad rumble, audio fallback), speech output (Web Speech or the user's own screen reader via ARIA live), command grammar for keyboard and voice. Emits events the UI renders. No DOM rendering. |
| `@unseen/braille` | Text and math to Braille: uncontracted UEB for words, Nemeth or UEB technical for math, from the parsed expression tree (ADR-018). Lays out tactile pages and writes swell paper or embosser SVG and PDF (graphic plus key pages). |
| `@unseen/relief` | Tactile page to a 3D printable raised relief: binary STL on a 2 mm base with calibrated heights (ADR-019). Runs client-side so export costs nothing. |
| `@unseen/sdk` | Typed client for `/api/*`, the Data API and the classroom realtime channel (with polling fallback). The only way the UI talks to the backend. |

### 4.2 Server (Next.js route handlers in `app/api`, logic in `server/`)

Thin route handlers call server-only modules:

- `server/ai`: Bedrock pipelines (extract, verify, tutor, describe), prompt templates, model routing, cost metering.
- `server/verify`: deterministic validators (math, circuits, geometry) and the render-back comparison.
- `server/realtime`: AppSync Events publisher (SigV4 signed).
- `server/media`: S3 presigned URLs, Polly synthesis with S3 cache.
- `server/guard`: rate limits, quotas, budget circuit breaker.
- `server/db`: typed Postgres access through `@aws-amplifygen3/db-js` (server) and the Data API (client, RLS).

### 4.3 Data (Amplify Postgres)

Draft tables, all in `public`, each migration with grants, RLS and policies:

| Table | Purpose | Access |
|---|---|---|
| `profiles` | role (`teacher`, `student`, `guest`), locale, audio prefs | owner only |
| `diagrams` | Tactile JSON (`jsonb`), subject, tags, source image key, status (`draft`, `ai_verified`, `teacher_verified`, `published`), full text search vector | owner; published rows readable by all |
| `diagram_versions` | immutable history of every change | owner |
| `ai_jobs` | step pipeline state, model ids, tokens, cost, verification report | owner; server writes |
| `assignments` | teacher homework built from a diagram + task spec | teacher owner; assigned students read |
| `submissions` | student answer document + full action log (keyboard and voice steps) + auto-grade | student owner; assignment teacher reads |
| `classrooms` | 6 digit join code, owner, channel secret, latest state snapshot | owner; members read snapshot |
| `classroom_members` | who joined, display name, assistive profile | owner and member |
| `challenge_runs` | anonymous Blindfold scores for the impact dashboard | insert by anyone, aggregate read only |
| `usage_counters` | per IP, user and day counters for paid calls | server only |

### 4.4 Other AWS resources (in `infra/`, CloudFormation)

| Resource | Why |
|---|---|
| S3 bucket `unseen-media-<env>` | user uploads, exports and Polly audio cache. Private, encrypted, lifecycle rule deletes unverified uploads after 30 days. Connected as the first-party `s3` integration. |
| AppSync Events API | namespace `class` for live classrooms. Subscribe with API key (read only), publish only with IAM from our server. |
| IAM role for the Amplify environment | least-privilege: Bedrock invoke on named models, S3 on one bucket, Polly synthesize, AppSync Events publish, logs. |
| EventBridge Scheduler + Lambda pinger | daily `GET /api/health` that touches the database, so the backend never pauses during judging. Alarms on failure. |
| Bedrock Guardrail | content filters for the AI tutor (users can be minors). |
| AWS Budgets + CloudWatch alarm | email at 50 and 80 percent of monthly cap. Today the account budget is set by hand outside IaC; moving it into `infra/` is tracked as WA-7. The app also stops paid calls itself (circuit breaker). |

## 5. Key flows

### 5.1 Blindfold Challenge (zero login, zero backend)

1. Landing page loads static Tactile documents (parabola, sine and cosine, parallel resistors) bundled at build time.
2. A 5 second headphone check plays left and right tones.
3. Screen goes fully black. `@unseen/engine` maps cursor x to stereo pan and y to pitch. Axis crossings click. Distance to the curve changes timbre. Near the vertex a chime grows.
4. User presses Space to lock a guess. The engine scores distance and time locally.
5. Blindfold lifts and shows the score. The run is sent fire-and-forget to `challenge_runs`. If the backend is asleep the score still shows.

### 5.2 Photo to Tactile (AI pipeline in short steps)

Each step is idempotent, finishes in under 45 seconds and records its result in `ai_jobs`. The SDK drives the steps and shows progress by voice.

1. `POST /api/uploads` returns a presigned S3 URL. The client resizes the image (max 2048 px) and uploads directly.
2. `POST /api/ai/jobs` creates the job (rate limited, 10 per visitor per day).
3. `POST /api/ai/jobs/:id/extract`: Qwen3-VL reads the image and must answer through a tool call that matches the Tactile JSON schema (ADR-005). An identical image with the same hint that already finished with high confidence is reused at zero cost (ADR-015). Function graphs must include the equation when one is readable.
4. `POST /api/ai/jobs/:id/check`: three layers.
   - **Schema check** (Zod). Fail means one repair round with the exact error list.
   - **Deterministic check.** Equations must parse and plot inside the axes. Vertex, roots and intersections are recomputed exactly and replace what the model claimed. Circuits are checked for connectivity, closed loops, power sources, missing values and shorted components.
   - **Blind review** (ADR-014). The engine asks factual questions with known answers (series or parallel, number of roots, where the curve turns). Amazon Nova 2 Lite, a different model family, answers from the image alone and the answers are compared deterministically.
5. The result gets a confidence level. Low confidence is spoken to the student ("I am not fully sure about this graph, ask your teacher to check it"). Only `teacher_verified` documents can be published to the Open Library.

### 5.3 Live Inclusive Classroom

1. Teacher (signed in) calls `POST /api/classrooms`. Server creates a 6 digit code and two random 128 bit channel ids: one for the students and one for the teacher's signals. A class expires after 4 hours, and starting a new one closes the teacher's previous class.
2. Student calls `POST /api/classrooms/<code>/join` with a name and gets the students' channel path, the AppSync Events endpoints, the subscribe-only API key and the current snapshot.
3. Teacher moves a slider. The client coalesces changes (max 10 per second) and calls `PATCH /api/classrooms/<code>`. The server checks ownership, saves the snapshot with a new version in Postgres, then publishes to `/class/<channel>` with IAM signing.
4. Each student's engine applies the change and re-sonifies at once, so the curve morphs in their ears while sighted peers watch it morph on the projector. Measured on preview (2026-12-08, warm): server work about 15 ms (the session check is cached for 30 seconds, the rate limit check runs alongside the class lookup, and the snapshot write runs alongside the publish), plus about 200 ms for the AppSync Events HTTP publish. From a test machine in Pakistan the median teacher request to student event time is about 0.6 seconds; the rest is the network to us-east-1 and back. The teacher's first slider move is sent at once, later moves at most every 100 ms. A faster path (the teacher's browser publishing over its own WebSocket through a Lambda authorizer) would remove the server hop but changes the WA-1 publish rule, so it waits for a decision.
5. Students send back "found it" or "help" signals through `POST /api/classrooms/<code>/signals`, published to the teacher's channel.
6. If the WebSocket drops, the client polls `GET /api/classrooms/<code>` every 2 seconds and keeps retrying the socket with backoff. Events carry a version, so a late or repeated event never rolls the state back.

Payloads are tiny JSON (well under the 5 KB metering unit), so one class of 30 students for an hour costs fractions of a cent.

### 5.4 Solve and Draw Back homework

1. Teacher creates an assignment from any diagram with a task spec (for example "move the parabola so the vertex is at (2, -1)" or "connect R1 in parallel with R2").
2. Student solves with keyboard or voice commands. The engine applies each command, confirms by audio and records an action log.
3. Submit stores the final document and the log. Auto-grading compares to the task spec deterministically.
4. The teacher sees the student's answer drawn visually, plus a replay of how the student explored it.

### 5.5 Physical export and Open Library

Braille SVG and PDF, and STL relief meshes are generated in the browser from the Tactile document (no server cost). Published documents are searchable with Postgres full text search. Narration audio for published documents is synthesized once with Polly and cached in S3 by content hash.

## 6. Speech strategy

| Need | Engine | Why |
|---|---|---|
| Instant readouts while exploring | The user's own screen reader through ARIA live, or Web Speech | zero latency, works offline, respects the user's own voice and speed |
| Narrated audio tours, library content | Amazon Polly neural voices, cached in S3 | consistent high quality voice, speech marks sync narration with the cursor |
| Urdu | Not in Polly today. Web Speech where the OS has an Urdu voice. | open question, see FEATURES.md |

## 7. Quality and verification layers

1. **Contract tests** on `@unseen/tactile-schema` (every fixture must validate).
2. **Unit tests** for engine math, Braille and STL output.
3. **Golden diagram set**: 50+ real textbook photos with hand-made expected documents. Every AI change is scored against it.
4. **Blind Persona Simulator** (`tools/persona-sim`): an AI agent that receives only the engine's audio cue stream as text (no visuals) and must complete tasks such as "find the vertex". This measures whether our audio carries enough information. It is a regression test, not proof of usability.
5. **End-to-end tests** against the `preview` deployment for every flow.
6. **Headless reference client**: a plain, fully accessible page that exercises every feature without the 3D UI. When every feature works there, the backend is done and only UI remains.
7. **Real users**: sessions with blind students and teachers before Jan 15. This is the only real proof.

## 8. Cost model (to be confirmed with the `estimating-aws-workload-costs` skill)

| Item | Hackathon month estimate |
|---|---|
| Amplify Gen 3 hosting, Postgres, auth | $0 (Basic plan) |
| Bedrock extraction (Qwen3-VL, about $0.005 each) + blind review (Nova 2 Lite, under $0.001), about 500 diagrams | under 5 dollars |
| Polly neural narration, cached once per published document | within the 1M character free tier |
| AppSync Events | within free tier (250k updates, 600k connection minutes) |
| S3, Scheduler, Lambda pinger, CloudWatch | cents |

The $100 credits cover the whole hackathon. A hard monthly cap in the app stops paid calls before the budget is hit.

## 9. Security and privacy

- Users can be minors: collect minimal data, no real names required for students, no tracking.
- Secrets live in Amplify secrets (`var set --secret`), never in code or `NEXT_PUBLIC_*`.
- Every table has RLS. Never `USING (true)` on private data.
- Uploaded images are private and expire unless the document is published.
- Bedrock Guardrails on the tutor. All model output is treated as untrusted and validated.
- The managed WAF stays on. Rate limits on every paid route.
