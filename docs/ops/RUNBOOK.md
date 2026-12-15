# Runbook and incident plan

How to keep Unseen running and what to do when it is not (WA-12). Commands are for Amplify Gen 3 (`aws amplifygen3`). Anything on `production`, and any delete, needs a human yes first.

## Where things are

| What | Where |
|---|---|
| App and backend | Amplify Gen 3 app `unseen`, environments `preview` and `production` |
| Health | `GET /api/health` (database, AI, media); pinged every 12 hours by `infra/ops.yaml` |
| Alarm | CloudWatch alarm `unseen-<env>-unhealthy` (the ping failed), sent to SNS topic `unseen-<env>-alerts` |
| Alert email | `aws cloudformation deploy --stack-name unseen-ops-<env> --template-file infra/ops.yaml --capabilities CAPABILITY_NAMED_IAM --parameter-overrides AlertEmail=<address>` (others keep their values), then confirm the email AWS sends |
| Logs | `aws amplifygen3 logs get --since 1h -e <env>`; errors: `--filter "ERROR"` |
| AI spend | `UNSEEN_AI_DAILY_BUDGET_USD` (default 5 USD a day), counted in `public.usage_counters` |
| Media | S3 bucket from `infra/environment.yaml` (`UNSEEN_MEDIA_BUCKET`) |

## Severity

| Level | Meaning | Examples | Respond |
|---|---|---|---|
| S1 | Students cannot study | Site down, every page errors, sign-in broken | At once |
| S2 | One paid or AI feature down | Photo to Tactile, tutor or narration failing; the rest works | Same day |
| S3 | Degraded | Slow pages, one lesson wrong, a voice missing | Next work day |

Every feature has an audio path with no AI (Explore, Equation, curriculum, offline mode), so an AI outage is S2, never S1.

## First five minutes

1. Open `/api/health` on the environment. It names the part that fails.
2. Read the last hour of errors: `aws amplifygen3 logs get --since 1h --filter "ERROR" -e <env>`.
3. Was there a deploy in the last hour? `aws amplifygen3 deployment list -e <env>`.
4. Decide: roll back (a recent deploy broke it) or mitigate (a dependency broke it).

## Playbooks

**A deploy broke the site.** Roll back to the last good deployment: `aws amplifygen3 rollback --env <env>`. A rollback does not turn off auto promote, so revert the bad commit on `main` before the next push. A rollback does not undo a database migration: migrations only add, so the old code still runs.

**Bedrock is failing or slow.** The model chains fall back on their own (ADR-020). If every model fails, the AI routes answer `unavailable` and the student keeps the exact engine paths. Nothing to do but watch the logs; check Bedrock service health.

**AI spend is running away.** The daily budget stops paid calls on its own and routes answer `daily_budget_reached`. To stop sooner: `aws amplifygen3 var set UNSEEN_AI_DAILY_BUDGET_USD 0 -e <env>`, then redeploy (variables take effect on the next deployment).

**Abuse or a flood of requests.** Per network rate limits answer 429 (`server/guard.ts`). The managed firewall is on. Look at `aws amplifygen3 logs get --log-type firewall -e <env>`.

**Database is paused or unreachable.** Health reports the database. A paused free tier backend wakes on the next request; if it does not, check the backend status in the Amplify console.

**Live class not delivering.** Students fall back to polling every 2 seconds, so the class keeps working. Check the AppSync Events API in `infra/` and its key in `UNSEEN_EVENTS_API_KEY`.

**A secret leaked.** Rotate it at its source, then `printf %s "$NEW" | aws amplifygen3 var set <NAME> --secret -e <env>` and redeploy. Never paste a secret into an issue or chat.

**Personal data exposed.** Treat as S1. Stop the route (roll back or disable it), find what rows and which period, delete what should not exist, and tell the affected teachers within 72 hours. Data kept is listed in [DATA_CLASSIFICATION.md](DATA_CLASSIFICATION.md).

## After an incident

Write a short note in `docs/ops/incidents/` (date, impact, timeline, cause, fix, one change that stops it coming back). No blame, no personal data in the note.

## Routine

| When | What |
|---|---|
| Every push | CI: audit gate, typecheck, lint, unit tests, build, browser tests; CodeQL |
| Daily (automatic) | `cleanup_expired()` and tour pre-warm through the health ping |
| Weekly | Dependabot pull requests; read CodeQL alerts |
| Before a production deploy | `npm run check`, browser tests against `preview`, `npm run eval` if a prompt or model changed |
