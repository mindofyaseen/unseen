import { presets } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { checkLink, docFingerprint, readCheckLink } from "../share/checkLink";
import { TILT, fingerX, tiltSpeed, tiltStep } from "./tilt";

describe("tilt explorer (1.9) and finger trace (1.8)", () => {
  it("keeps still near flat and rolls faster the more it tilts", () => {
    expect(tiltSpeed(0)).toBe(0);
    expect(tiltSpeed(TILT.deadDeg)).toBe(0);
    expect(tiltSpeed(null)).toBe(0);
    expect(tiltSpeed(10)).toBeGreaterThan(0);
    expect(tiltSpeed(-20)).toBeLessThan(0);
    expect(tiltSpeed(25)).toBeGreaterThan(tiltSpeed(10));
    expect(tiltSpeed(80)).toBe(TILT.maxShare);
  });

  it("stays inside the range and ignores long pauses", () => {
    expect(tiltStep(4.9, 90, 1000, -5, 5)).toBe(5);
    expect(tiltStep(0, 90, 5000, -5, 5)).toBeCloseTo(0.25, 5);
  });

  it("maps a finger to x", () => {
    expect(fingerX(150, { left: 100, width: 200 }, -5, 5)).toBe(-2.5);
    expect(fingerX(-50, { left: 100, width: 200 }, -5, 5)).toBe(-5);
  });
});

describe("share check link (1.12)", () => {
  const doc = presets()[0]!.doc;
  it("carries the diagram in the fragment and checks it again on open", async () => {
    const link = await checkLink("https://example.test", doc);
    expect(link).toMatch(/^https:\/\/example\.test\/v2\/check#d=/);
    const r = await readCheckLink(new URL(link).hash);
    expect(r.ok && r.matches).toBe(true);
    expect(r.ok && r.gate.ok).toBe(true);
    expect(await docFingerprint(doc)).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/);
  });

  it("notices a changed or damaged link", async () => {
    const link = await checkLink("https://example.test", doc);
    const tampered = await readCheckLink(new URL(link).hash.replace(/f=[^&]+/, "f=0000-0000-0000"));
    expect(tampered.ok && tampered.matches).toBe(false);
    expect(await readCheckLink("#d=nonsense")).toMatchObject({ ok: false });
    expect(await readCheckLink("")).toMatchObject({ ok: false });
  });
});
