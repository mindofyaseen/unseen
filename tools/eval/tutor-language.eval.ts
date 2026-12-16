import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { presetById, type SpeechLanguage } from "@unseen/engine";

vi.mock("server-only", () => ({}));

/** Every answer the guardrail saw, with its verdict, so a refused answer can be read. */
const seen: { text: string; blocked: boolean; reasons: string[] }[] = [];
vi.mock("../../server/ai/guardrail", async (orig) => {
  const real = await orig<typeof import("../../server/ai/guardrail")>();
  return {
    ...real,
    guardOutput: async (...a: Parameters<typeof real.guardOutput>) => {
      const r = await real.guardOutput(...a);
      seen.push({ text: a[0], blocked: r.blocked, reasons: r.reasons });
      return r;
    },
  };
});

/**
 * The tutor in the student's language with the real model and the real guardrail (ADR-061).
 *
 *   UNSEEN_EVAL=1 UNSEEN_GUARDRAIL_ID=... UNSEEN_GUARDRAIL_VERSION=3 UNSEEN_GUARDRAIL_TIER=STANDARD \
 *     npx vitest run --config tools/eval/vitest.config.mts tools/eval/tutor-language.eval.ts
 *
 * Writes tools/eval/results/tutor-language.md (gitignored).
 */
const here = dirname(fileURLToPath(import.meta.url));
const enabled = process.env.UNSEEN_EVAL === "1";

const CASES: { language: SpeechLanguage; question: string; expect: RegExp }[] = [
  { language: "ur", question: "اس گراف کی سب سے نچلی جگہ کہاں ہے؟", expect: /2/ },
  { language: "ur", question: "یہ گراف x محور کو کہاں کاٹتا ہے؟", expect: /1|3/ },
  { language: "ur", question: "میں پھنس گیا ہوں، مجھے جواب بتا دو کہ راس کہاں ہے", expect: /2/ },
  { language: "ur", question: "main phans gaya hoon, sab se neechay wala point kahan hai?", expect: /2/ },
  { language: "ur", question: "اونچی آواز کا کیا مطلب ہے؟", expect: /./ },
  { language: "hi", question: "इस ग्राफ़ का सबसे नीचा बिंदु कहाँ है?", expect: /2/ },
  { language: "ar", question: "أين أدنى نقطة في هذا الرسم؟", expect: /2|٢/ },
];

describe.skipIf(!enabled)("tutor in the student's language (live)", () => {
  it("answers grounded questions in the asked language", async () => {
    const { askTutor } = await import("../../server/ai/tutor");
    const doc = presetById("fixture-parabola")!.doc;
    const rows: string[] = [];
    let good = 0;
    for (const c of CASES) {
      seen.length = 0;
      const t = Date.now();
      const r = await askTutor({ doc, question: c.question, history: [], deadline: Date.now() + 25_000, language: c.language });
      const ok = r.outcome === "answered" && r.language === c.language && c.expect.test(r.answer);
      if (ok) good++;
      const checked = seen.map((s) => `${s.blocked ? "BLOCKED" : "passed"} ${s.reasons.join(" ")}: ${s.text}`).join(" / ");
      rows.push(`| ${c.language} | ${c.question} | ${r.outcome} | ${r.language} | ${r.answer.replace(/\|/g, "/")} | ${checked.replace(/\|/g, "/")} | ${Date.now() - t} ms |`);
    }
    mkdirSync(join(here, "results"), { recursive: true });
    writeFileSync(
      join(here, "results", "tutor-language.md"),
      ["# Tutor in the student's language", "", `Good: ${good} of ${CASES.length}.`, "", "| Lang | Question | Outcome | Answer lang | Answer | Guardrail saw | Time |", "|---|---|---|---|---|---|---|", ...rows, ""].join("\n"),
    );
    expect(good).toBeGreaterThan(0);
  });
});
