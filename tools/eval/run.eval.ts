import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
import { processTactileDoc } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import cases from "./cases.json";
import { scoreCase, type CaseScore, type CaseSpec } from "./score";

vi.mock("server-only", () => ({}));

/**
 * Golden set runner (Phase 8 M4). Runs the real Photo to Tactile steps on every image with the
 * developer's own AWS credentials (not the live API, which allows 10 AI jobs a day per caller),
 * and scores each document twice: before and after deterministic repair.
 *
 *   UNSEEN_EVAL=1 npm run eval                         reuse cached model answers, rescore for free
 *   UNSEEN_EVAL=1 UNSEEN_EVAL_FRESH=1 npm run eval     call the models again
 *   UNSEEN_EVAL_ONLY=c-series,g-rectangle              run some cases only
 *
 * Model answers are cached in tools/eval/results/raw (gitignored); the summary goes to
 * tools/eval/results/report.md and report.json.
 */

const here = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(here, "results");
const RAW = join(RESULTS, "raw");
const enabled = process.env.UNSEEN_EVAL === "1";
const fresh = process.env.UNSEEN_EVAL_FRESH === "1";
const only = (process.env.UNSEEN_EVAL_ONLY ?? "").split(",").filter(Boolean);
const selected = (cases.cases as CaseSpec[]).filter((c) => only.length === 0 || only.includes(c.id));

interface Review {
  agreement: number | null;
  asked: number;
  answered: number;
  reviewer: string;
  mismatches: string[];
  costMicros: number;
  latencyMs: number;
}

interface Raw {
  id: string;
  ok: boolean;
  error?: string;
  doc?: TactileDoc;
  model: string;
  fallback: boolean;
  attempts: number;
  latencyMs: number;
  costMicros: number;
  crosscheck?: Review | null;
  at: string;
}

interface Row {
  id: string;
  model: string;
  latencyMs: number;
  costMicros: number;
  before: CaseScore | null;
  after: CaseScore | null;
  repairs: string[];
  spokenDropped: number;
  crosscheck: Review | null;
  error?: string;
}

const rows: Row[] = [];

async function extractCase(c: CaseSpec): Promise<Raw> {
  const { extractTactileDoc } = await import("../../server/ai/extract");
  const { crosscheck } = await import("../../server/ai/crosscheck");
  const image = new Uint8Array(readFileSync(join(here, "images", c.image)));
  const start = Date.now();
  const res = await extractTactileDoc({ image, format: "png", id: c.id, deadline: Date.now() + 55_000, jobId: `eval-${c.id}` });
  const raw: Raw = {
    id: c.id,
    ok: res.ok,
    error: res.ok ? undefined : res.error,
    doc: res.ok ? res.doc : undefined,
    model: res.usage.model,
    fallback: !!res.usage.fallback,
    attempts: res.attempts,
    latencyMs: Date.now() - start,
    costMicros: res.usage.costMicros,
    at: new Date().toISOString(),
  };
  if (res.ok) {
    // The reviewer sees the processed document, as in the live pipeline.
    const t = Date.now();
    const cc = await crosscheck({ image, format: "png", doc: processTactileDoc(res.doc).doc, deadline: Date.now() + 45_000, jobId: `eval-${c.id}`, extractor: res.usage.model });
    raw.crosscheck =
      cc.ok && cc.result
        ? {
            agreement: cc.result.agreement,
            asked: cc.result.asked,
            answered: cc.result.answered,
            reviewer: cc.result.reviewer,
            mismatches: cc.result.mismatches.map((m) => `${m.question} expected ${m.expected}, got ${m.got}`),
            costMicros: cc.usage.costMicros,
            latencyMs: Date.now() - t,
          }
        : null;
  }
  return raw;
}

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "n/a");
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

function writeReport() {
  if (!rows.length) return;
  const scored = rows.filter((r) => r.after && r.before);
  const beforePass = scored.filter((r) => r.before!.pass).length;
  const afterPass = scored.filter((r) => r.after!.pass).length;
  const checks = (pick: "before" | "after") => scored.flatMap((r) => r[pick]!.checks);
  const passed = (pick: "before" | "after") => checks(pick).filter((c) => c.pass).length;
  const cc = rows.filter((r) => r.crosscheck && r.crosscheck.agreement !== null);
  const cost = rows.reduce((s, r) => s + r.costMicros + (r.crosscheck?.costMicros ?? 0), 0);
  const lat = rows.map((r) => r.latencyMs);
  const s = (x: CaseScore | null) => (x ? `${pct(x.score, 1)}${x.pass ? " pass" : ""}` : "error");
  const lines = [
    "# Golden set results",
    "",
    `Cases: ${rows.length}. Extracted: ${scored.length}. Passing every check: ${beforePass} before repair, ${afterPass} after repair.`,
    `Checks passed: ${pct(passed("before"), checks("before").length)} before repair, ${pct(passed("after"), checks("after").length)} after.`,
    `Blind review agreement: ${cc.length ? pct(cc.reduce((sum, r) => sum + r.crosscheck!.agreement!, 0), cc.length) : "n/a"} over ${cc.length} cases.`,
    `Extraction latency p50 ${(quantile(lat, 0.5) / 1000).toFixed(1)} s, p95 ${(quantile(lat, 0.95) / 1000).toFixed(1)} s. Estimated model cost $${(cost / 1e6).toFixed(4)} in total.`,
    "",
    "| Case | Model | Before | After | Repairs | Review | Still wrong |",
    "|---|---|---|---|---|---|---|",
    ...rows.map((r) => {
      const fails = r.after?.checks.filter((c) => !c.pass).map((c) => `${c.id}: ${c.detail}`).join("; ") ?? r.error ?? "";
      const review = r.crosscheck ? `${r.crosscheck.answered}/${r.crosscheck.asked}, ${r.crosscheck.agreement === null ? "n/a" : pct(r.crosscheck.agreement, 1)}` : "none";
      return `| ${r.id} | ${r.model.split(".").slice(-1)[0]} | ${s(r.before)} | ${s(r.after)} | ${r.repairs.join(", ") || "none"} | ${review} | ${fails.replace(/\|/g, "/") || "nothing"} |`;
    }),
    "",
  ];
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(join(RESULTS, "report.md"), lines.join("\n"));
  writeFileSync(join(RESULTS, "report.json"), JSON.stringify(rows, null, 2));
  console.log(lines.join("\n"));
}

describe.skipIf(!enabled)("golden set", () => {
  afterAll(writeReport);

  for (const c of selected) {
    it(c.id, async () => {
      mkdirSync(RAW, { recursive: true });
      const file = join(RAW, `${c.id}.json`);
      let raw: Raw;
      if (!fresh && existsSync(file)) raw = JSON.parse(readFileSync(file, "utf8")) as Raw;
      else {
        raw = await extractCase(c);
        writeFileSync(file, JSON.stringify(raw, null, 2));
      }
      const row: Row = {
        id: c.id,
        model: raw.model,
        latencyMs: raw.latencyMs,
        costMicros: raw.costMicros,
        before: null,
        after: null,
        repairs: [],
        spokenDropped: 0,
        crosscheck: raw.crosscheck ?? null,
        error: raw.error,
      };
      rows.push(row);
      const parsed = raw.doc ? parseTactileDoc(raw.doc) : null;
      if (!parsed?.ok) {
        row.error ??= "cached document no longer validates";
        return;
      }
      const { checkSpokenText } = await import("../../server/ai/spoken");
      row.before = scoreCase(c.expect, (await checkSpokenText(processTactileDoc(parsed.doc, { repair: false }).doc)).doc);
      const after = processTactileDoc(parsed.doc);
      const checked = await checkSpokenText(after.doc);
      row.spokenDropped = checked.dropped.length;
      row.repairs = after.report.checks.filter((k) => k.id.startsWith("repair.")).map((k) => k.id.slice(7));
      row.after = scoreCase(c.expect, checked.doc);
      expect(row.after).toBeTruthy();
    });
  }
});
