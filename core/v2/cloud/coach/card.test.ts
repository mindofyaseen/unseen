import { describe, expect, it } from "vitest";
import { pagesToPdf, presetBrfSize } from "@unseen/braille";
import { EMPTY_PLAN_LINE, planCard, planCardLines } from "./card";
import { MISSIONS, missionById } from "./missions";

const mission = missionById("audio-library")!;

describe("planCardLines", () => {
  it("lists every part and every link of a mission plan", () => {
    const lines = planCardLines(mission.plan, mission.title);
    expect(lines[0]).toBe("The school audio library. 7 parts and 6 links.");
    expect(lines).toContain("Nearby copies: CloudFront, a content network");
    expect(lines).toContain("Student: visitor");
    expect(lines).toContain("Student to Nearby copies");
    expect(lines).toContain("Library worker to Lesson list");
    for (const m of MISSIONS) {
      const all = planCardLines(m.plan, m.title);
      expect(all.length).toBe(1 + 2 + m.plan.nodes.length + m.plan.edges.length);
      for (const l of all) expect(l).not.toMatch(/[–—]/);
    }
  });

  it("says clearly when the plan is empty", () => {
    expect(planCardLines({ nodes: [], edges: [] })).toEqual(["My cloud plan", EMPTY_PLAN_LINE]);
    expect(planCard({ nodes: [], edges: [] }).lines).toContain("Your plan is empty. Choose a mission or add a part first.");
  });
});

describe("planCard", () => {
  it("keeps every BRF line within the page width and pages within the page length", () => {
    for (const preset of ["text-11x11", "text-a4"] as const) {
      const size = presetBrfSize(preset);
      for (const m of MISSIONS) {
        const { brf } = planCard(m.plan, m.title, { brfPreset: preset });
        expect(brf.endsWith("\r\n")).toBe(true);
        for (const page of brf.split("\f")) {
          const lines = page.replace(/^\r\n/, "").replace(/\r\n$/, "").split("\r\n");
          expect(lines.length).toBeLessThanOrEqual(size.lines);
          for (const l of lines) {
            expect(l.length).toBeLessThanOrEqual(size.cells);
            expect(l).toMatch(/^[ -_]*$/);
          }
        }
      }
    }
  });

  it("makes tactile pages that render to a PDF", () => {
    const card = planCard(mission.plan, mission.title);
    expect(card.pages.length).toBeGreaterThan(0);
    expect(card.pages.flatMap((p) => p.items).some((i) => i.kind === "braille")).toBe(true);
    const pdf = new TextDecoder().decode(pagesToPdf(card.pages));
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(planCard(mission.plan, mission.title, { printText: false }).pages.flatMap((p) => p.items).every((i) => i.kind !== "print")).toBe(true);
  });
});
