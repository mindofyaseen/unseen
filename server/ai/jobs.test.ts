import { beforeEach, describe, expect, it, vi } from "vitest";
import { presetById } from "@unseen/engine";
import { ApiError } from "../errors";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("../db", () => ({ query }));
const readImage = vi.fn();
vi.mock("../media", () => ({ readImage }));
const extractTactileDoc = vi.fn();
vi.mock("./extract", () => ({ extractTactileDoc }));
const crosscheck = vi.fn();
vi.mock("./crosscheck", async (orig) => ({ ...(await orig<typeof import("./crosscheck")>()), crosscheck }));
const checkSpokenText = vi.fn();
vi.mock("./spoken", () => ({ checkSpokenText }));
const budgetAvailable = vi.fn();
vi.mock("./budget", () => ({ budgetAvailable }));

const { createJob, publicJob, runCheck, runExtract } = await import("./jobs");
type JobRow = import("./jobs").JobRow;

const ID = "0b6f2c1e-1111-4222-8333-444455556666";
const doc = { ...structuredClone(presetById("fixture-parabola")!.doc) };
doc.meta = { ...doc.meta, confidence: "high", source: { kind: "photo" } };
const QWEN = "qwen.qwen3-vl-235b-a22b";
const usage = (model = QWEN) => ({ model, inputTokens: 100, outputTokens: 50, costMicros: 900 });
const agree = { agreement: 1, mismatches: [], reviewer: "nova" };

/** One row of public.ai_jobs, changed by the statements of the module. */
let row: JobRow | null;
let cached: Partial<JobRow>[];
const named = (name: string) => Object.assign(new Error(name), { name });

beforeEach(() => {
  row = { id: ID, requester: "ip:x", image_key: "uploads/2026-12-23/x.png", image_sha256: null, hint: null, status: "created", doc: null, report: null, crosscheck: null, confidence: null, models: [], cost_micros: "0", error: null, created_at: "now" };
  cached = [];
  query.mockReset().mockImplementation(async (sql: string, v: unknown[]) => {
    if (sql.startsWith("select * from public.ai_jobs where id")) return { rows: row ? [{ ...row }] : [] };
    if (sql.includes("image_sha256 = $1 and status = 'done'")) return { rows: cached };
    if (!row) return { rows: [] };
    if (sql.includes("interval '90 seconds'")) {
      if (row.status !== v[1]) return { rows: [] };
      row.status = v[2] as JobRow["status"];
    } else if (sql.includes("status = 'done'")) Object.assign(row, { status: "done", doc: v[1], report: v[2], crosscheck: v[3], confidence: v[4], models: [...row.models, ...(v[5] as string[])], error: null });
    else if (sql.includes("status = 'extracted'")) Object.assign(row, { status: "extracted", doc: v[1] });
    else if (sql.includes("array_append")) row.models = [...row.models, v[1] as string];
    else if (sql.includes("set status = $2, error = $3")) Object.assign(row, { status: v[1], error: v[2] });
    return { rows: [{ ...row }] };
  });
  readImage.mockReset().mockResolvedValue({ bytes: new Uint8Array([1]), format: "png", sha256: "f".repeat(64) });
  extractTactileDoc.mockReset().mockResolvedValue({ ok: true, doc, usage: usage(), attempts: 1 });
  crosscheck.mockReset().mockResolvedValue({ ok: true, result: agree, usage: usage("nova") });
  checkSpokenText.mockReset().mockImplementation(async (d: unknown) => ({ doc: d, dropped: [], masked: false, guardrail: "passed" }));
  budgetAvailable.mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
const extracted = () => Object.assign(row!, { status: "extracted", doc: structuredClone(doc), models: [QWEN] });
const checks = () => row!.report!.checks.filter((c) => /^(spoken|model|review)\./.test(c.id)).map((c) => c.id);

describe("a photo job", () => {
  it("belongs to the teacher who made it", async () => {
    await createJob({ requester: "ip:x", ownerId: "u1", imageKey: "k" });
    expect(query.mock.calls[0]![0]).toContain("owner_id");
    expect(query.mock.calls[0]![1]).toEqual(["ip:x", "u1", "k", null]);
  });

  it("goes from the photo to a checked diagram, within the platform's minute", async () => {
    expect((await runExtract(ID)).status).toBe("extracted");
    expect(extractTactileDoc.mock.calls[0]![0].deadline).toBeLessThanOrEqual(Date.now() + 50_000);
    const done = await runCheck(ID);
    expect(done).toMatchObject({ status: "done", confidence: "high", models: [QWEN, "nova"] });
    expect(checks()).toEqual([]);
  });

  it("never carries the photo's storage key, also not from an older result", () => {
    const old = { ...row!, status: "done" as const, doc: { ...doc, meta: { ...doc.meta, source: { kind: "photo" as const, imageKey: "uploads/secret.png" } } } };
    const seen = publicJob(old);
    expect(JSON.stringify(seen)).not.toMatch(/uploads|ip:x/);
    expect(seen.doc!.meta.source).toEqual({ kind: "photo" });
    expect(publicJob(row!).doc).toBeNull();
  });

  it("reuses a good result for the same photo at no cost", async () => {
    cached = [{ doc: { ...doc, id: "other" }, report: null, crosscheck: null, confidence: "high" }];
    budgetAvailable.mockResolvedValue(false);
    const job = await runExtract(ID);
    expect(job).toMatchObject({ status: "done", confidence: "high" });
    expect(job.doc!.id).toBe(ID);
    expect(extractTactileDoc).not.toHaveBeenCalled();
  });

  it("answers a repeated step with the job as it is", async () => {
    extracted();
    expect((await runExtract(ID)).status).toBe("extracted");
    expect(readImage).not.toHaveBeenCalled();
    Object.assign(row!, { status: "failed", error: "extraction_failed" });
    await expect(runExtract(ID)).rejects.toMatchObject({ status: 422, code: "extraction_failed" });
    Object.assign(row!, { status: "created" });
    await expect(runCheck(ID)).rejects.toMatchObject({ status: 409, code: "not_extracted_yet" });
    row = null;
    await expect(runExtract(ID)).rejects.toMatchObject({ status: 404 });
  });
});

describe("a step that fails", () => {
  it.each([
    ["the storage does not answer", () => readImage.mockRejectedValue(Object.assign(new Error("reset"), { code: "ECONNRESET" })), "model_busy_retry"],
    ["the model is busy", () => extractTactileDoc.mockRejectedValue(named("ThrottlingException")), "model_busy_retry"],
    ["the model ran out of time", () => extractTactileDoc.mockResolvedValue({ ok: false, timedOut: true, error: "late", usage: { ...usage(), inputTokens: 0 }, attempts: 0 }), "model_busy_retry"],
    ["the budget is used up", () => budgetAvailable.mockResolvedValue(false), "daily_ai_budget_reached"],
  ])("can be tried again when %s", async (_, breakIt, code) => {
    breakIt();
    await expect(runExtract(ID)).rejects.toMatchObject({ status: 503, code });
    expect(row).toMatchObject({ status: "created", error: null, models: [] });
  });

  it.each([
    ["the photo never arrived", () => readImage.mockRejectedValue(new ApiError(404, "image_not_found")), 404, "image_not_found"],
    ["there is no diagram in it", () => extractTactileDoc.mockResolvedValue({ ok: false, error: "schema", issues: [{ path: "elements", message: "empty" }], usage: usage(), attempts: 2 }), 422, "extraction_failed"],
    ["the picture cannot be opened", () => extractTactileDoc.mockRejectedValue(named("ValidationException")), 422, "extraction_failed"],
    ["we have a bug or no access", () => extractTactileDoc.mockRejectedValue(named("AccessDeniedException")), 500, "internal_error"],
  ])("ends the job when %s, with a code and no details", async (_, breakIt, status, code) => {
    breakIt();
    await expect(runExtract(ID)).rejects.toMatchObject({ status, code });
    expect(row).toMatchObject({ status: "failed", error: code });
  });
});

describe("the check", () => {
  beforeEach(extracted);

  it("reads the photo, the words and the budget at the same time", async () => {
    const started: string[] = [];
    const slow = (name: string, value: unknown) => async () => {
      started.push(name);
      await new Promise((r) => setTimeout(r, 5));
      return value;
    };
    readImage.mockImplementation(slow("photo", { bytes: new Uint8Array([1]), format: "png", sha256: "x" }));
    budgetAvailable.mockImplementation(slow("budget", true));
    checkSpokenText.mockImplementation(async (d: unknown) => {
      expect(started).toEqual([]);
      await new Promise((r) => setTimeout(r, 1));
      expect(started).toEqual(["photo", "budget"]);
      return { doc: d, dropped: [], masked: false, guardrail: "passed" };
    });
    await runCheck(ID);
    // The reviewer gets the words that passed, never the raw ones.
    expect(crosscheck.mock.calls[0]![0].doc).toBe((await checkSpokenText.mock.results[0]!.value).doc);
  });

  it.each([
    ["the photo is gone", () => readImage.mockRejectedValue(new ApiError(404, "image_not_found"))],
    ["the budget is used up", () => budgetAvailable.mockResolvedValue(false)],
    ["the second model fails", () => crosscheck.mockRejectedValue(named("ThrottlingException"))],
    ["the second model does not answer the questions", () => crosscheck.mockResolvedValue({ ok: false, error: "x", usage: usage("nova") })],
  ])("still ends when %s, and a teacher is told", async (_, breakIt) => {
    breakIt();
    expect(await runCheck(ID)).toMatchObject({ status: "done", confidence: "medium" });
    expect(checks()).toEqual(["review.missing"]);
  });

  it("does not call it a missing review when there is nothing to ask", async () => {
    crosscheck.mockResolvedValue({ ok: true, result: null, usage: { ...usage("nova"), inputTokens: 0 } });
    expect(await runCheck(ID)).toMatchObject({ status: "done", models: [QWEN] });
    expect(checks()).toEqual([]);
  });

  it("is never sure about words that were removed or not checked", async () => {
    checkSpokenText.mockImplementation(async (d: unknown) => ({ doc: d, dropped: ["meta.title"], masked: false, guardrail: "passed" }));
    expect((await runCheck(ID)).confidence).toBe("medium");
    expect(checks()).toEqual(["spoken.filtered"]);
    extracted();
    checkSpokenText.mockImplementation(async (d: unknown) => ({ doc: d, dropped: [], masked: false, guardrail: "unchecked" }));
    expect((await runCheck(ID)).confidence).toBe("medium");
    expect(checks()).toEqual(["spoken.unchecked"]);
  });

  it("has no result when nothing of the diagram may be shown", async () => {
    checkSpokenText.mockImplementation(async (d: typeof doc) => ({ doc: { ...d, elements: [] }, dropped: ["elements.0.text"], masked: false, guardrail: "blocked" }));
    await expect(runCheck(ID)).rejects.toMatchObject({ status: 422, code: "extraction_failed" });
    expect(row!.status).toBe("failed");
  });

  it("waits for another try when the database has a fault", async () => {
    checkSpokenText.mockRejectedValue(Object.assign(new Error("x"), { code: "57P01" }));
    await expect(runCheck(ID)).rejects.toMatchObject({ status: 503, code: "model_busy_retry" });
    expect(row).toMatchObject({ status: "extracted", error: null });
  });
});

describe("geometry from a photo", () => {
  const triangle = {
    ...structuredClone(doc),
    meta: { ...doc.meta, subject: "math.geometry" },
    elements: [{ id: "abc", type: "polygon", points: [[0, 0], [4, 0], [0, 3]], style: {} }],
    landmarks: [],
    params: [],
  } as unknown as typeof doc;

  it("is never more than low, and a shape only diagram is never high", async () => {
    Object.assign(row!, { status: "extracted", doc: structuredClone(triangle), models: [QWEN] });
    const done = await runCheck(ID);
    expect(done.confidence).toBe("medium");
    expect(done.doc!.meta.verification.status).toBe("draft");
    expect(done.doc!.meta.categoryConfidence).toEqual([expect.objectContaining({ category: "geometry", level: "low", suggest: "exact_input" })]);
    expect(row!.report!.checks.map((c) => c.id)).toContain("geometry.photo");
    expect(publicJob(row!).doc!.meta.categoryConfidence![0]!.level).toBe("low");
  });

  it("does not change a graph that was checked well", async () => {
    extracted();
    const done = await runCheck(ID);
    expect(done.confidence).toBe("high");
    expect(done.doc!.meta.categoryConfidence).toEqual([{ category: "function", level: "high", reason: expect.any(String) }]);
    expect(row!.report!.checks.map((c) => c.id)).not.toContain("geometry.photo");
  });

  it("is only judged for photos", async () => {
    Object.assign(row!, { status: "extracted", doc: { ...structuredClone(triangle), meta: { ...triangle.meta, source: { kind: "manual" } } }, models: [QWEN] });
    const done = await runCheck(ID);
    expect(done.confidence).toBe("high");
    expect(done.doc!.meta.categoryConfidence).toBeUndefined();
  });
});
