# Build Roadmap

Big phases, each ending in something tested, deployed and verified in the cloud. Dates are targets. Feature IDs refer to [FEATURES.md](FEATURES.md).

Development runs against live AWS: `preview` for iteration and staging, `production` for judging (production deploys need a human yes).

## Phase 1: Foundation and cloud (Dec 7 to Dec 9)
- npm workspaces monorepo, strict TypeScript, lint, unit tests, GitHub Actions CI
- `@unseen/tactile-schema` v1 with fixtures and contract tests
- Next.js app on Amplify Gen 3 with backend (Postgres, auth) deployed to `preview`
- `infra/` CloudFormation: least-privilege environment role, media bucket
- `/api/health` that checks the database
- **Exit:** CI green, `preview` URL answers 200, health reports database `ok`

## Phase 2: Sensory engine and Blindfold Challenge (Dec 9 to Dec 14)
- `@unseen/engine`: math sampling, cursor and landmark model, sonification mapping, haptics with fallbacks, speech, keyboard grammar
- Blindfold Challenge logic and the headless reference client (F01 to F04, F07, F22)
- **Exit:** a blind-folded person finds the vertex with audio only on the `preview` URL

## Phase 3: AI vision pipeline and verification (Dec 13 to Dec 20)
- S3 uploads, Bedrock extract (Claude Sonnet 4.6), deterministic verifiers, cross-model render-back check (Nova 2 Lite), confidence
- Equation to Tactile (no AI), golden diagram set and scoring (F05, F06, F18, F21)
- **Exit:** golden set accuracy report checked in

## Phase 4: Data, auth, library and homework (Dec 18 to Dec 26)
- Migrations with RLS for every table, teacher accounts, guest students
- Open Library with search, teacher verification, homework with auto-grading and replay (F09, F13, F14)

## Phase 5: Live Classroom (Dec 24 to Dec 30)
- AppSync Events in `infra/`, publish route, SDK realtime client with polling fallback (F10)

## Phase 6: Physical export (Dec 28 to Jan 3)
- Braille (UEB and Nemeth) SVG and PDF, STL relief (F11, F12)

## Phase 7: Hardening (Jan 2 to Jan 8)
- Rate limits, budget circuit breaker, keep-warm scheduler, alarms (F23, F24)
- AI tutor, Polly narration, Blind Persona Simulator (F15, F16, F20)
- End-to-end tests, security review, Well-Architected review, cost estimate

## Phase 8: Ship (Jan 8 to Jan 15)
- Production deploy, real user sessions, impact dashboard (F17)
- README, article (500+ words), demo video script, Agent Toolkit proof screenshot

## Status 2026-12-16
Phases 1 to 7 and every feature from "After the hackathon" (offline, six languages, textbooks, LTI, Braille displays, science) are built and on `preview`. What is left is trust, depth and the ship step. The plan below replaces the old Phase 8.

## Phase 9: Trust and operations (Dec 16 to Dec 23)
Closes the open Well-Architected findings that need no account owner.
- WA-10: CI security gates: Dependabot, an `npm audit` gate for high and critical issues, CodeQL, and the e2e browser suite in CI
- WA-12: runbook, incident plan, threat model and data classification table in `docs/ops/`
- WA-11: written targets (p95 latency per route, RTO and RPO, error budget) and a repeatable latency check in `tools/checks`
- WA-5 and WA-7: the health alarm emails someone (SNS topic, address given at deploy time) and the account budget moves into `infra/ops.yaml`
- WA-8: CloudTrail and GuardDuty are written in `infra/` but deployed only after the user agrees, because they cost money
- **Exit:** CI blocks a vulnerable dependency or a failing browser test; WA-5, 7, 10, 11 and 12 closed or waiting only on the user
- **Status 2026-12-16:** done on `main` and green in CI. Waiting on the user: the alert email (WA-5), replacing the hand made budget (WA-7), deploying `infra/security.yaml` (WA-8, billed), MFA (WA-6). Still open: a restore drill and a load test (WA-11).

## Phase 10: Depth for the student (Dec 24 to Jan 5)
- Urdu deeper: Urdu topic names in search and voice, the tutor and the assistant answer in Urdu when Urdu is chosen (fixed reply tables first, model only for the tutor)
- Offline a whole curriculum level: save every tour of a level in one step, with a size shown before saving
- Browser tests for signed-in teacher pages with a test account on `preview` (homework, study classes, tests, "Your data")
- More persona simulator tasks (homework, a test with extra time, offline) and a score kept per run
- **Exit:** a student can study a full level offline and in Urdu, and every page has a browser test
- **Status 2026-12-16:** done: Urdu tutor answers on a Standard tier guardrail on preview (ADR-061), Urdu assistant and voice replies (ADR-062), Urdu topic names in search and voice (ADR-063), offline save of a whole level with the size said first (ADR-064; tours of a level are still saved one by one). Open: signed-in teacher browser tests, more persona simulator tasks.

## Phase 11: Ship (Jan 6 to Jan 15)
- Production deploy and live checks on the production URL (needs the user's yes)
- Real device checks by the user: an Urdu voice phone, a Braille display, a Moodle or Canvas sandbox
- Final Well-Architected review only if the user asks; the demo video and article stay parked until the user brings them back

## After the hackathon
Phase 2 and 2028 items in FEATURES.md (offline PWA, multilingual, batch textbooks, LTI, Braille displays, chemistry and biology).
