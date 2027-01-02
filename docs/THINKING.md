# How we think and work on Unseen

For the partner and the partner's AI coding agent. CLAUDE.md gives the rules; this file gives the reasons behind them, the way decisions are made and where the work stands. Written 2027-01-02 from the owner's and the core team's working notes.

## 1. The north star

- **Blind first, not accessible after.** Every feature starts from what a blind student does, hears and feels. Audio must carry every task alone. Vision and vibration may add to a task but never be needed for it.
- **Built on blind strengths.** A feature idea must turn a skill blind people already have into a strength: holding a spatial map in memory, listening at 2x to 3x speed, Braille reading, keyboard and terminal comfort, audio memory, learning routes. Generic learning features (mastery maps, spaced review, summaries) were rejected by the owner on 2026-12-31 for this reason.
- **Blind and sighted together.** A blind student and a sighted teacher or classmate use the same page. Where roles meet, the blind student leads (for example Architect and builder in the Cloud studio).
- **Free to run.** The product is for blind students and NGOs. No paid plans, no billed AWS services outside the free tier, AI capped at 1 USD a day. Before adding any AWS resource, check that it is free and say so.
- **A real product, not only a hackathon entry.** The hackathon (AWS "Amplify Your Ideas", #social-good, due 2027-01-15) is the first milestone.

## 2. How a feature idea is chosen

1. The owner and the team discuss the idea first. Critique goes both ways: push back on weak ideas, and accept push back.
2. Ideas are shown as a table: feature, the blind skill or life situation it builds on, what is learned, how it is built, effort.
3. Cited papers, numbers and prices are checked before they are used. If a claim cannot be verified, say so plainly (see docs/research when it is shared).
4. Order of work: idea, system design, docs, then code. One feature at a time.

Examples of kept ideas: bring your own idea to the cloud playground, life missions from Pakistani school life, hints that never give the answer away, teach the coach back, the four tools of 2027-01-01 (Mental map, Point first, Architect and builder, Braille card).

## 3. Design principles in the code

- **The AI explains, the code decides.** A model writes words and proposals only. Whether a plan is valid, whether a fix worked, whether a path is right or a build matches: pure code decides (validateGraph, applyOps, checkFix, checkRecall, compareBuild). A judge can trust every "correct".
- **Grounded and guarded.** Every model answer is grounded in facts built from the student's own work, goes through the Bedrock guardrail on input and output, has maxTokens set and a deadline, and is checked with zod. When a check refuses, the student hears a plain, true fallback (a hint from the ladder, "your plan has no queue yet"), never an invented answer.
- **Offline first.** Building, missions, hints, challenges, the mental map, architect mode and the Braille card work without a connection. Each AI part says plainly when it needs one.
- **One polite live region.** Each page says its results in one place, in short sentences, with the point first. Keyboard only; no drag and drop; a 320 px wide screen works.
- **The same input always sounds the same.** One Tactile document gives one scene; sound, touch, Braille and every export read the scene, never an image or a model's words (docs/TACTILE_SCHEMA.md).
- **Student words are never stored or logged.** Logs carry steps, outcomes, models, costs and scores only. A unit test (server/log.pii.test.ts) checks this.
- **UI and backend stay apart.** Pure logic in core/ and packages/, server logic in server/ and app/api/, UI in features/, components/ and app/(site)/. The 3D folders (scenes/, components/stage/, components/film/, shaders/) belong to the frontend partner and are not touched by the core team.

## 4. How we build

- **Skills first.** Before AWS, Bedrock or product work, load the matching Agent Toolkit or product skill and follow it; never guess an AWS command or limit.
- **Parallel agents, separate files.** Big phases are split into parts that own different files, built in parallel, then reviewed, wired and tested by the lead before any commit.
- **Measure, never round up.** Golden sets (tools/eval) report exact counts, for example coach questions 15 of 15 on 2027-01-01. The load check (tests/live/coach-load.spec.ts) gives p50, p95 and outcomes. Never invent a number, a user or a quote.
- **Tests at every layer.** Unit tests (vitest), browser tests with axe, keyboard journeys and offline checks (Playwright), the Blind Persona Simulator (tools/persona-sim), golden sets and live checks against preview.
- **Lessons from the coach (2026-12-31 to 2027-01-01).** Most refused answers were not ungrounded: the relevance check refused answers that ended with a follow-up question, and answers about a part the plan did not have. The fixes were to drop a closing question, to say plainly that the part is missing, and to retry once on a relevance-only refusal. The guardrail threshold was never lowered.

## 5. How a change ships

1. `npm run check` (typecheck, lint, unit tests) and `npm run build` pass; CI is green for the commit.
2. `node tools/deploy/package.mjs <dir>` makes a clean package of exactly that commit, then `aws amplifygen3 deploy -e preview` from that folder.
3. Check preview: the pages, one real AI call, the load check when the AI changed.
4. Production only with the owner's yes for that commit: `aws amplifygen3 deploy -e production`.
5. Every table has its grants, RLS and policies in its migration. An applied migration is never edited. Secrets only through `aws amplifygen3 var set --secret`.
6. Ask the owner before: production deploys, deleting data or AWS resources, IAM or account changes, `local reset`.

## 6. Where things stand (2027-01-02)

- **Production:** the classic labs, Unseen 2.0 pages, the offline pages, the homework desk, the judges' demo at /demo and the Cloud studio at /v2/cloud/studio with the AI coach and its four blind-first tools.
- **What has no screen yet:** see docs/API_HANDOFF.md, section "NO UI YET: FOR THE FRONTEND PARTNER".
- **Backend work that is open:** a route for voice brain tier 2, a route to send formula SSML to Polly, a two-device Architect and builder (needs a realtime channel), a short-lived token per live classroom (WA-1), TOTP for teacher accounts (possible through the backend.auth twoFactor plugin; not chosen yet), Braille grade 2.
- **Hackathon work that is open:** sessions with real blind students or teachers, the video under 3 minutes and the article.

## 7. Working with the owner

- Chat with the owner in Roman Urdu. Code, comments and docs in clear English with no em dashes, no en dashes and no Oxford commas.
- Be a strategist: recommend one option with the reason, and say when an idea is weak or inefficient.
- Report results with exact numbers and say plainly what was not done and why.
