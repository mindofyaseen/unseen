# Well-Architected Checklist

Unseen is reviewed against the AWS Well-Architected Framework (all six pillars) plus the Generative AI Lens at every major phase and every infrastructure or backend milestone (ADR-016). Each review loads the `aws-well-architected-review` skill, reads the live framework pages and writes its report and evidence ledger. Reviews repeat until every pillar scores 5 of 5 or every remaining gap has a written, accepted reason.

## Review log

| Date | Milestone | Mode | Result | Report |
|---|---|---|---|---|
| (pending) | Phase 3 AI pipeline complete | full + GenAI Lens | | |

## Tracked findings

Each finding stays open until it is implemented, tested and verified on `preview`. Status: `open`, `wip`, `done`.

### WA-1 Classroom channel isolation (Phase 5, Security)

**Requirement:** the AppSync Events `class` namespace publishes with `AWS_IAM` only (the server) and subscribes with `API_KEY` only (students). No student can listen to another class.

**Design notes (critique of the original wording):**
- Auth modes are set per namespace (`publishAuthModes`, `subscribeAuthModes`), so the first half is plain configuration.
- Wildcard subscriptions such as `/class/*` are a built-in AppSync Events feature. There is no switch that turns them off. Block them in the namespace `onSubscribe` handler, which rejects any channel path containing `*` and any path that does not match `/class/<128 bit id>`.
- The API key ships to every browser, so it is not a secret. Isolation rests on the unguessable channel id plus the `onSubscribe` check.

**Verify:** a test subscribes to `/class/*` and to a random id and expects both to be rejected; a test publishes with the API key and expects rejection.

**Implemented (2026-12-08):** `infra/environment.yaml` creates the Event API (`DefaultPublishAuthModes` IAM, `DefaultSubscribeAuthModes` API key), the `class` namespace with `PublishAuthModes: AWS_IAM`, `SubscribeAuthModes: API_KEY` and an `onSubscribe` handler that rejects any path with `*` and any path other than `/class/<32 lowercase hex>`. The environment role may only `appsync:EventPublish` on that namespace. Students get a channel id only by joining with the class code; teachers get a separate signal channel id.

**Verified live on preview (2026-12-08):** subscribing to `/class/*` and `/class/*/*` is rejected; so are a short id, an uppercase id and a three-segment path. A valid random id is accepted (unguessable ids are the isolation). Publishing with the API key returns HTTP 401. The Phase 5 end-to-end check (32 of 32) confirms that IAM publishing from the server reaches subscribers and that another teacher cannot read or change a class.

**Status:** done (preview). The production stack carries the same Event API and namespace since 2026-12-08; it is verified on production after the first production deploy.

### WA-2 Prompt injection defense for vision extraction (Phase 3, Security, GenAI Lens)

**Requirement:** text printed inside a photo ("ignore your instructions...") must not change what the system does. This covers the extraction fields students hear (`narration`, `label`, `text`, `meta.title`), not only the AI Tutor.

**Already in place:** extraction is forced through one tool call with a strict schema, the model has no tools with side effects, Zod validates every field and length, landmarks are recomputed from the math, and the blind review checks structure.

**Still to add (cost conscious):**
- A cheap deterministic filter on spoken text fields: length caps, no URLs, no instruction-like phrases. A matching field is dropped and the result is capped at `medium`.
- Amazon Bedrock Guardrails `ApplyGuardrail` (prompt attack filter) only on the short narration strings, never on the image.

**Verify:** a golden-set image whose caption contains an injection must produce a document without that text and with confidence no higher than `medium`.

**Status:** open

### WA-3 Graceful model fallback (Phase 3, Reliability)

**Requirement:** a Bedrock throttle, timeout or service error never fails a live demo.

**Design notes (critique of the original wording):**
- Claude Sonnet 4.6 is not callable on this account until the Anthropic use case form is approved, so the primary extractor today is Qwen3-VL (ADR-005).
- Nova Pro was measured to misread circuit topology in every run. A fallback must therefore lower trust: any result from a fallback model is capped at `medium` confidence, and the blind review still runs.
- The chain is configuration, not code: `UNSEEN_MODEL_EXTRACT` holds an ordered list. The planned chain is Sonnet 4.6 (when approved), then Qwen3-VL, then Nova Pro. A fallback only triggers on `ThrottlingException`, `ModelTimeoutException`, `ServiceUnavailableException`, `InternalServerException` or our own deadline, never on validation or access errors.
- Equation to Tactile and the static Blindfold Challenge need no model at all, so the core demo works even when Bedrock is down.

**Verify:** a test forces the first model to throw a throttle error and expects the second model's result with confidence `medium` or lower.

**Status:** open

### WA-4 Structured AI logs (Phase 3, Operational Excellence)

**Requirement:** every model call writes one JSON log line to CloudWatch with `jobId`, `step`, `modelId`, `latencyMs`, `inputTokens`, `outputTokens`, `costMicros`, `outcome` and `attempt`.

**Already in place:** failures log JSON with the job id. Token use and cost are stored per job in `ai_jobs`.

**Still to add:** one success and failure line per call from a shared logger, and a CloudWatch Logs Insights query in this file for cost per day and p95 latency per model.

**Verify:** `aws amplifygen3 logs get --filter "modelId"` shows one line per call after a live job.

**Status:** open
