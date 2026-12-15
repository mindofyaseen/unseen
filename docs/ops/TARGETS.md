# Targets: KPIs, latency, recovery

What "working well" means for Unseen, in numbers we check (WA-11). Latency targets are measured from outside AWS on a warm environment with `node tools/checks/latency.mjs <base-url>`, which reads [tools/checks/targets.json](../../tools/checks/targets.json) and fails when a route misses.

## Latency

| Route kind | Target p95 | How checked | Last measured (preview, 2026-12-16) |
|---|---|---|---|
| Pages (`/`, `/learn`, `/reference/explore`, `/book`) | 1.5 s to first byte and body | `tools/checks/latency.mjs` | 239 to 321 ms |
| Read APIs (`/api/voices`, `/api/impact`, `/api/curriculum`) | 1.2 to 1.5 s | `tools/checks/latency.mjs` | 110 to 217 ms |
| A key press to the sound and the spoken words | 100 ms | In the browser, engine only, no network | Engine runs locally |
| Assistant turn that needs the model | 4 s | `npm run eval:assistant` and the `assistant` log lines | Watched in logs |
| Tutor answer | 8 s | Tutor log lines | Watched in logs |
| Photo to Tactile job | 45 s, always under the 60 s route limit | Job timings in `public.ai_jobs` | Watched in logs |
| Guided tour, cached audio | 1.5 s to the first step | Tour route timings | Watched in logs |

Paid routes are not in the automatic check, so running it costs nothing.

## Availability and errors

| Measure | Target |
|---|---|
| Health ping success | 99.5 percent a month (the alarm fires on a failed ping) |
| Server errors (5xx) on pages | Under 0.5 percent of requests a day |
| AI routes answering `unavailable` | Under 2 percent outside a Bedrock incident |
| Browser tests on `main` | Always green before a production deploy |

## Recovery

| Measure | Target | How |
|---|---|---|
| RTO, bad deploy | 15 minutes | `aws amplifygen3 rollback --env <env>` ([RUNBOOK.md](RUNBOOK.md)) |
| RTO, AI provider down | 0: the engine paths need no AI; model chains fall back | ADR-020 |
| RPO, database | Set by the managed Postgres backups of the Amplify backend | **Open:** confirm the backup schedule and run one restore drill on `preview` |
| RPO, media | Uploads are temporary (30 days); narration audio is recreated on demand | Nothing to restore |

## Product KPIs (shown on `/reference/impact`)

| KPI | Why |
|---|---|
| Diagrams made accessible (photo, equation, page, library) | The core promise |
| Blindfold Challenge runs and median distance to the target | Shows that sound alone is enough |
| Lessons practised and tasks graded | Real study, not only demos |
| Library diagrams verified by a teacher | Trust in what a blind student hears |

**Not yet:** a load test. The free plan and the per network limits bound the load; a test with 30 students in one live class is planned before the first school uses it.
