import { TOPICS } from "@unseen/curriculum";
import { presets } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { checkSolid, checkWatertight, dome, frustum, circle } from "./mesh";
import { glueStencilPdf, mirrorDots, slateGuidePdf, slateLines, svgColours, swellSvg } from "./paper";
import { RELIEF_V2, reliefV2 } from "./relief";

const parabola = presets().find((p) => p.doc.elements.some((e) => e.type === "function"))!.doc;
const pdfText = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("watertight check (3.2)", () => {
  it("passes a closed box and a dome, and fails a box with a face missing or flipped", () => {
    const box = frustum([[0, 0], [1, 0], [1, 1], [0, 1]], 0, 1);
    expect(checkSolid({ role: "x", tris: box })).toMatchObject({ open: false, flipped: false });
    expect(checkSolid({ role: "x", tris: dome([0, 0], 1.5, 0.7, -0.2, 0) })).toMatchObject({ open: false, flipped: false });
    expect(checkSolid({ role: "x", tris: box.slice(1) }).open).toBe(true);
    const flipped = box.map((t, i) => (i === 0 ? ([t[0], t[2], t[1]] as typeof t) : t));
    expect(checkSolid({ role: "x", tris: flipped }).flipped).toBe(true);
    expect(checkWatertight([]).ok).toBe(false);
    expect(circle([0, 0], 1, 4)).toHaveLength(4);
  });
});

describe("multi height relief (3.2)", () => {
  it("makes a watertight print with round Braille, key points above the line and axes low", () => {
    const r = reliefV2(parabola);
    expect(r.check.ok).toBe(true);
    expect(r.badge).toMatch(/^Watertight/);
    expect(r.sizeMm[2]).toBeCloseTo(RELIEF_V2.base + RELIEF_V2.heights.landmark, 1);
    expect(RELIEF_V2.heights.landmark).toBeGreaterThan(RELIEF_V2.heights.data);
    expect(RELIEF_V2.heights.data).toBeGreaterThan(RELIEF_V2.heights.axis);
    expect(new DataView(r.stl).getUint32(80, true)).toBe(r.check.triangles);
  });

  it("is watertight for every verified example", () => {
    for (const p of presets()) expect(reliefV2(p.doc).check.ok, p.doc.id).toBe(true);
  }, 60_000);
});

describe("swell paper (3.3)", () => {
  it("uses only pure black and white, and no print text", () => {
    for (const t of TOPICS.slice(0, 20)) {
      const svg = swellSvg(t.doc);
      for (const c of svgColours(svg)) expect(["#000000", "#ffffff", "none"], `${t.id}: ${c}`).toContain(c);
      expect(svg).not.toContain("<text");
    }
  });
});

describe("slate and stylus guide (3.4)", () => {
  it("mirrors each cell", () => {
    expect(mirrorDots([1, 2, 4])).toEqual([1, 4, 5]);
    expect(mirrorDots([1, 2, 3, 4, 5, 6])).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("writes the title and captions as a PDF", () => {
    expect(slateLines(parabola)[0]!.print).toBe(parabola.meta.title);
    const pdf = pdfText(slateGuidePdf(parabola));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("Mirrored: write right to left");
  });
});

describe("glue gun stencil (3.5)", () => {
  it("is a PDF with the stencil and its key", () => {
    const pdf = pdfText(glueStencilPdf(parabola));
    expect(pdf).toContain("/Count 2");
    expect(pdf).toContain("glue gun stencil key");
  });
});
