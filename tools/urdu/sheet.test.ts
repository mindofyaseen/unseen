import { writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { toCsv, urduSheet } from "./sheet";

vi.mock("server-only", () => ({}));

const URDU = /[؀-ۿ]/;

describe("the Urdu review sheet (Unseen 2.0, 5.4)", async () => {
  const { TUTOR_URDU } = await import("@/server/ai/tutor");
  const rows = urduSheet(TUTOR_URDU);

  it("has a row for every table the app speaks or understands", () => {
    const areas = new Set(rows.map((r) => r.area));
    for (const a of ["spoken positions and modes", "math words", "assistant and voice replies", "page names", "help", "voice commands (Urdu script)", "voice commands (Roman Urdu)", "topic search terms", "tutor fixed lines", "v2 lab layers", "v2 lab hints", "v2 lab fixed lines"]) expect(areas, a).toContain(a);
    expect(rows.length).toBeGreaterThan(250);
  });

  it("every Urdu script row is in Urdu, and every row says what it means in English", () => {
    for (const r of rows) {
      expect(r.english.trim(), `${r.area}: ${r.key}`).not.toBe("");
      if (!r.area.includes("Roman")) expect(URDU.test(r.urdu), `${r.area}: ${r.key}`).toBe(true);
    }
  });

  it("is a CSV that keeps commas, quotes and Urdu intact", () => {
    const csv = toCsv([{ area: "a", key: "k", english: 'say "x, y"', urdu: "x، y" }]);
    expect(csv.startsWith("﻿area,key,english,urdu,")).toBe(true);
    expect(csv).toContain('"say ""x, y"""');
    expect(csv).toContain("x، y");
  });

  it("writes the sheet when asked", () => {
    const out = process.env.UNSEEN_URDU_SHEET;
    if (!out) return;
    writeFileSync(out, toCsv(rows), "utf8");
  });
});
