import { describe, expect, it } from "vitest";
import { parseExpr, presetById } from "@unseen/engine";
import { cell, dotsOf, isBraille, toDots } from "./cells";
import { nemeth, nemethEquation, nemethNumber, NEMETH_OPEN } from "./nemeth";
import { ueb, uebMath } from "./ueb";
import { layoutTactile, sampleFunction, wrapBraille } from "./layout";
import { brailleDots, pageToSvg, pagesToPdf } from "./render";
import { printExpr } from "./mathcommon";

const N = (src: string) => toDots(nemeth(parseExpr(src)));
const U = (src: string) => toDots(uebMath(parseExpr(src)));

describe("cells", () => {
  it("maps dot numbers to Unicode Braille and back", () => {
    expect(cell("1")).toBe("⠁");
    expect(cell("123456")).toBe("⠿");
    expect(dotsOf(cell("134"))).toEqual([1, 3, 4]);
    expect(isBraille("⠁⠀")).toBe(true);
    expect(isBraille("a")).toBe(false);
  });
});

describe("UEB text (uncontracted)", () => {
  it("spells words letter by letter", () => expect(toDots(ueb("cat"))).toBe("14 1 2345"));
  it("marks a capital letter", () => expect(toDots(ueb("Hello"))).toBe("6 125 15 123 123 135"));
  it("marks a capitalised word once", () => expect(toDots(ueb("UEB"))).toBe("6 6 136 15 12"));
  it("writes numbers with the numeric indicator", () => expect(toDots(ueb("100 ohm"))).toBe("3456 1 245 245 0 135 125 134"));
  it("keeps numeric mode across a decimal point", () => expect(toDots(ueb("2.5"))).toBe("3456 12 256 15"));
  it("adds the grade 1 indicator before a to j after a number", () => expect(toDots(ueb("3a"))).toBe("3456 14 56 1"));
  it("needs no grade 1 indicator for letters after j", () => expect(toDots(ueb("4x"))).toBe("3456 145 1346"));
  it("drops accents and unknown symbols", () => expect(toDots(ueb("café"))).toBe("14 1 124 15"));
});

describe("UEB technical math", () => {
  it("writes a power with the superscript indicator", () => expect(U("x^2")).toBe("1346 35 3456 12"));
  it("writes a quadratic", () => expect(U("x^2 - 4x + 3")).toBe("1346 35 3456 12 5 36 3456 145 1346 5 235 3456 14"));
  it("writes a numeric fraction with one indicator", () => expect(U("1/2")).toBe("3456 1 34 12"));
  it("groups a compound exponent", () => expect(U("x^(n+1)")).toBe("1346 35 126 1345 5 235 3456 1 345"));
  it("adds the grade 1 indicator for a letter a to j after a number", () => expect(U("2a")).toBe("3456 12 56 1"));
  it("writes a general fraction", () => expect(U("x/2")).toBe("12356 1346 46 34 3456 12 23456"));
  it("writes a square root", () => expect(U("sqrt(x)")).toBe("146 1346 346"));
});

describe("Nemeth", () => {
  it("writes a quadratic with level indicators", () => expect(N("x^2 - 4x + 3")).toBe("1346 45 23 5 36 256 1346 346 25"));
  it("writes y = x^2 with spaced comparison", () =>
    expect(toDots(nemethEquation("y", parseExpr("x^2")))).toBe("13456 0 46 13 0 1346 45 23"));
  it("uses the numeric indicator after a space", () =>
    expect(toDots(nemethEquation("y", parseExpr("3x - 2")))).toBe("13456 0 46 13 0 3456 25 1346 36 23"));
  it("writes a simple fraction", () => expect(N("1/2")).toBe("1456 2 34 23 3456"));
  it("writes a complex fraction", () => expect(N("(1/x)/2")).toBe("6 1456 1456 2 34 1346 3456 6 34 23 6 3456"));
  it("writes decimals with dots 46", () => expect(N("0.5")).toBe("3456 356 46 26"));
  it("writes a radical with its terminator", () => expect(N("sqrt(x)")).toBe("345 1346 12456"));
  it("returns to the baseline only when needed", () => expect(N("x^2 + y^2")).toBe("1346 45 23 5 346 13456 45 23"));
  it("writes a negative exponent", () => expect(N("e^-x")).toBe("15 45 36 1346"));
  it("shows a cross between two numbers", () => expect(N("2*3")).toBe("3456 23 4 16 25"));
  it("writes pi with the Greek indicator", () => expect(N("pi x")).toBe("46 1234 1346"));
  it("brackets a sum raised to a power", () => expect(N("(x+1)^2")).toBe("12356 1346 346 2 23456 45 23"));
  it("brackets a sum after a minus", () => expect(N("x - (y + 1)")).toBe("1346 36 12356 13456 346 2 23456"));
  it("writes a negated power without brackets", () => expect(N("-x^2")).toBe("36 1346 45 23"));
  it("writes standalone axis numbers", () => {
    expect(toDots(nemethNumber(10))).toBe("3456 2 356");
    expect(toDots(nemethNumber(-5))).toBe("36 26");
  });
});

describe("print form of expressions", () => {
  it("keeps the grouping the Braille has", () => {
    expect(printExpr(parseExpr("x^2 - 4x + 3"))).toBe("x^2 - 4x + 3");
    expect(printExpr(parseExpr("x - (y + 1)"))).toBe("x - (y + 1)");
    expect(printExpr(parseExpr("2*3"))).toBe("2*3");
  });
});

describe("sampleFunction", () => {
  it("clips a curve exactly at the top edge", () => {
    const runs = sampleFunction((x) => x * x, -3, 3, 0, 4, 600);
    expect(runs).toHaveLength(1);
    const run = runs[0]!;
    expect(run[0]![1]).toBeCloseTo(4, 6);
    expect(run[0]![0]).toBeCloseTo(-2, 6);
    expect(run[run.length - 1]![0]).toBeCloseTo(2, 6);
  });
  it("splits a curve that leaves and comes back", () => {
    expect(sampleFunction((x) => 1 / x, -2, 2, -3, 3, 400)).toHaveLength(2);
  });
});

describe("wrapBraille", () => {
  it("wraps at blank cells and indents runover lines", () => {
    const text = ueb("one two three four");
    const lines = wrapBraille(text, 9);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => [...l].length <= 9)).toBe(true);
    expect(lines[1]!.startsWith("⠀⠀")).toBe(true);
  });
});

describe("layoutTactile", () => {
  const parabola = presetById("fixture-parabola")!.doc;

  it("draws a graph with axes, a thick data line, landmarks and Braille labels", () => {
    const { graphic, key, pages } = layoutTactile(parabola, { paper: "letter" });
    const roles = graphic.items.map((i) => ("role" in i ? i.role : i.kind));
    expect(roles).toContain("axis");
    expect(roles).toContain("data");
    expect(roles).toContain("landmark");
    expect(roles).toContain("orientation");
    expect(graphic.items.filter((i) => i.kind === "braille").every((i) => i.kind === "braille" && isBraille(i.text))).toBe(true);
    // Every raised item stays on the paper.
    for (const item of graphic.items) {
      const pts = item.kind === "line" || item.kind === "area" ? item.points : item.kind === "print" ? [] : [item.at];
      for (const [x, y] of pts) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(graphic.widthMm);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(graphic.heightMm);
      }
    }
    const a = key.find((k) => k.key === "A")!;
    expect(a.print).toMatch(/^A, solid line: y = /);
    expect(a.braille).toContain(NEMETH_OPEN);
    expect(pages.length).toBeGreaterThanOrEqual(2);
  });

  it("uses UEB math when asked and puts live parameter values into the key", () => {
    const doc = presetById("fixture-parabola")!.doc;
    const p = doc.params[0];
    const { key } = layoutTactile(doc, { math: "ueb", params: p ? { [p.id]: p.max } : {} });
    const a = key.find((k) => k.key === "A")!;
    expect(a.braille).not.toContain(NEMETH_OPEN);
    if (p) expect(a.print).not.toMatch(new RegExp(`\\b${p.id}\\b`));
  });

  it("tags circuit components and explains them in the key", () => {
    const circuit = presetById("preset-series-circuit");
    if (!circuit) return;
    const { graphic, key } = layoutTactile(circuit.doc);
    expect(graphic.items.some((i) => i.kind === "line" && i.role === "wire")).toBe(true);
    expect(key.some((k) => /^R1: resistor/.test(k.print))).toBe(true);
  });

  it("leaves out the grey print when asked", () => {
    const { pages } = layoutTactile(parabola, { printText: false });
    expect(pages.every((p) => p.items.every((i) => i.kind !== "print"))).toBe(true);
  });
});

describe("render", () => {
  const parabola = presetById("fixture-parabola")!.doc;

  it("places Braille dots at standard spacing", () => {
    const dots = brailleDots(cell("123456") + cell("1"), [10, 20]);
    expect(dots).toContainEqual([10, 20]);
    expect(dots).toContainEqual([12.5, 25]);
    expect(dots).toContainEqual([16.2, 20]);
    expect(dots).toHaveLength(7);
  });

  it("writes an accessible SVG at real size", () => {
    const { graphic } = layoutTactile(parabola);
    const svg = pageToSvg(graphic, { description: "A parabola" });
    expect(svg).toMatch(/^<svg[^>]+width="279.4mm" height="215.9mm"/);
    expect(svg).toContain("<title>");
    expect(svg).toContain("<desc>A parabola</desc>");
    expect((svg.match(/<circle/g) ?? []).length).toBeGreaterThan(20);
  });

  it("writes a valid PDF with one page per tactile page and a correct cross reference table", () => {
    const { pages } = layoutTactile(parabola);
    const bytes = pagesToPdf(pages);
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain(`/Count ${pages.length}`);
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe("xref");
    const offsets = [...text.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((off, i) => expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    for (const m of text.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
      const start = m.index! + m[0].length;
      expect(text.slice(start + Number(m[1]), start + Number(m[1]) + 10)).toBe("\nendstream");
    }
  });
});

describe("simplify", () => {
  it("folds parameter values into a readable expression", async () => {
    const { simplify } = await import("./mathcommon");
    const sub = (src: string) => printExpr(simplify(parseExpr(src)));
    expect(sub("2*1*x - 1^2")).toBe("2x - 1");
    expect(sub("1*x^2 + (-4)*x + 3")).toBe("x^2 - 4x + 3");
    expect(sub("0*x + 5")).toBe("5");
    expect(sub("x - (-2)")).toBe("x + 2");
    expect(sub("1/3")).toBe("1/3");
  });
});
