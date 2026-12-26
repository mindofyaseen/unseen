import { describe, expect, it, vi } from "vitest";
import { HOMEWORK_LIMITS, presetById } from "@unseen/engine";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ query: vi.fn() }));
const { Answer, History, Voice, checkedDoc, classCode, letterCode, uuid } = await import("./shapes");
const { isLetterCode, newDigitCode, newLetterCode, withFreshCode } = await import("./codes");

const missing = expect.objectContaining({ status: 404, code: "not_found" });

describe("values from an address", () => {
  it("takes a homework or study class code in any case, and answers 404 to one that cannot exist", () => {
    expect(letterCode("abc234")).toBe("ABC234");
    for (const bad of ["ABC10O", "ABC23", "ABC2345", "", "../../"]) expect(() => letterCode(bad), bad).toThrowError(missing);
  });

  it("takes six digits for a live class and a whole id for the rest", () => {
    expect(classCode("012345")).toBe("012345");
    for (const bad of ["12345", "1234567", "12345a"]) expect(() => classCode(bad), bad).toThrowError(missing);
    const id = "0B6F2C1E-1111-4222-8333-444455556666";
    expect(uuid(id)).toBe(id.toLowerCase());
    for (const bad of ["1", `${id}0`, "0b6f2c1e111142228333444455556666"]) expect(() => uuid(bad), bad).toThrowError(missing);
  });
});

describe("request shapes", () => {
  it("limits what a browser may send as an answer", () => {
    const answer = { cursor: [0, 0], marks: [], params: { a: 1 }, edges: [] };
    expect(Answer.safeParse(answer).success).toBe(true);
    expect(Answer.safeParse({ ...answer, marks: Array(HOMEWORK_LIMITS.marks).fill([0, 0]) }).success).toBe(true);
    expect(Answer.safeParse({ ...answer, marks: Array(HOMEWORK_LIMITS.marks + 1).fill([0, 0]) }).success).toBe(false);
    expect(Answer.safeParse({ ...answer, edges: Array(HOMEWORK_LIMITS.edges + 1).fill(["a", "b"]) }).success).toBe(false);
    expect(Answer.safeParse({ ...answer, cursor: [0, Infinity] }).success).toBe(false);
    expect(Answer.safeParse({ ...answer, params: { ["x".repeat(33)]: 1 } }).success).toBe(false);
    expect(History.parse(undefined)).toEqual([]);
    expect(History.safeParse([{ role: "system", text: "x" }]).success).toBe(false);
  });

  it("forgets a voice style it does not know, so the voice still speaks", () => {
    expect(Voice.parse({ voice: "Ruth", style: "calm" }).style).toBe("calm");
    expect(Voice.parse({ voice: "Ruth", style: "opera" }).style).toBeUndefined();
    expect(Voice.safeParse({ voice: "Ruth", speed: 9 }).success).toBe(false);
  });
});

describe("checkedDoc", () => {
  const doc = presetById("fixture-parabola")!.doc;

  it("refuses what is not a diagram and a diagram that contradicts itself", () => {
    expect(() => checkedDoc({ hello: 1 })).toThrowError(expect.objectContaining({ status: 400, code: "invalid_doc" }));
    const wrong = structuredClone(doc);
    const curve = wrong.elements[0]!;
    if (curve.type === "function") curve.expr = "this is no math";
    expect(() => checkedDoc(wrong)).toThrowError(expect.objectContaining({ status: 400, code: "doc_fails_verification" }));
  });

  it("drops the storage key of the photo and leaves the caller's object alone", () => {
    const input = { ...structuredClone(doc), meta: { ...doc.meta, source: { kind: "photo", imageKey: "uploads/2026-12-23/x.png" } } };
    expect(JSON.stringify(checkedDoc(input))).not.toContain("uploads/");
    expect(checkedDoc(input).meta.source).toEqual({ kind: "photo" });
    expect(input.meta.source.imageKey).toContain("uploads/");
  });
});

describe("codes", () => {
  it("are easy to read aloud", () => {
    for (let i = 0; i < 200; i++) {
      expect(isLetterCode(newLetterCode())).toBe(true);
      expect(newDigitCode()).toMatch(/^\d{6}$/);
    }
  });

  it("tries another code while one is taken, and gives up in the end", async () => {
    const taken = Object.assign(new Error("duplicate"), { code: "23505" });
    const insert = vi.fn().mockRejectedValueOnce(taken).mockRejectedValueOnce(taken).mockImplementation(async (code: string) => code);
    expect(await withFreshCode(() => `c${insert.mock.calls.length}`, insert)).toBe("c2");
    await expect(withFreshCode(() => "x", () => Promise.reject(taken))).rejects.toBe(taken);
    const once = vi.fn(() => Promise.reject(new Error("down")));
    await expect(withFreshCode(() => "x", once)).rejects.toThrow("down");
    expect(once).toHaveBeenCalledOnce();
  });
});
