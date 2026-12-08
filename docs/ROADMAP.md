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

## After the hackathon
Phase 2 and 2028 items in FEATURES.md (offline PWA, multilingual, batch textbooks, LTI, Braille displays, chemistry and biology).
