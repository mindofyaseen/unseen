import { describe, expect, it } from "vitest";
import { TACTILE_SCHEMA_ID, assertTactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { parseExpr, presetById, presets } from "@unseen/engine";
import { cell, dotsOf, isBraille, toDots } from "./cells";
import { nemeth, nemethEquation, nemethNumber, NEMETH_OPEN } from "./nemeth";
import { ueb, uebMath } from "./ueb";
import { layoutTactile, wrapBraille } from "./layout";
import { brailleDots, pageToSvg, pagesToPdf } from "./render";
import { formatNumber, printExpr } from "./mathcommon";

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
  it("drops accents and unknown symbols", () => {
    expect(toDots(ueb("caf\u00E9"))).toBe("14 1 124 15");
    expect(toDots(ueb("a \u2603 b"))).toBe("1 0 12"); // a snowman, and no second blank in its place
  });
});

describe("signs in UEB text (Guidelines for Technical Material, UKAAF table B018)", () => {
  it.each([
    ["\u2212", "5 36"], // minus
    ["\u00B1", "456 235"], // plus or minus
    ["\u2213", "456 36"],
    ["\u00D7", "5 236"],
    ["\u00B7", "5 256"], // dot
    ["\u2260", "5 2356 4 156"], // not equal, which must never lose its stroke
    ["\u2264", "456 4 126"],
    ["\u2265", "456 4 345"],
    ["\u2248", "45 35"],
    ["\u221D", "456 5 2356"],
    ["\u221A", "5 146"],
    ["\u221E", "3456 123456"],
    ["\u2032", "2356"],
    ["\u2026", "256 256 256"],
    ["{", "456 126"],
    ["}", "456 345"],
    ["|", "456 1256"],
    ["~", "4 35"],
    ["\\", "456 16"],
    ["\u20AC", "4 15"],
    ["\u00A3", "4 123"],
    ["\u2192", "1256 135"],
    ["\u21CC", "45 456 2356"], // equilibrium
    ["\u2220", "456 246"], // angle
    ["\u2225", "3456 123"], // parallel
    ["\u2234", "6 16"], // therefore
  ])("writes %s", (sign, dots) => expect(toDots(ueb(sign))).toBe(dots));

  it("writes Greek letters, small and capital", () => {
    expect(toDots(ueb("\u03B1"))).toBe("46 1");
    expect(toDots(ueb("\u03B8"))).toBe("46 1456");
    expect(toDots(ueb("\u03B7"))).toBe("46 156");
    expect(toDots(ueb("\u03C7"))).toBe("46 12346");
    expect(toDots(ueb("\u0394"))).toBe("6 46 145");
    expect(toDots(ueb("5 \u03A9"))).toBe("3456 15 0 6 46 2456");
    expect(toDots(ueb("5 \u2126"))).toBe("3456 15 0 6 46 2456"); // the ohm sign
    expect(toDots(ueb("\u00B5"))).toBe("46 134"); // the micro sign
  });

  it("writes raised and lowered characters with a level indicator", () => {
    expect(toDots(ueb("m\u00B2"))).toBe("134 35 3456 12");
    expect(toDots(ueb("H\u2082O"))).toBe("6 125 26 3456 12 6 135");
    // Negative exponents are grouped (rule 7.5).
    expect(toDots(ueb("10\u207B\u00B3"))).toBe("3456 1 245 35 126 5 36 3456 14 345");
    expect(toDots(ueb("x^2"))).toBe("1346 35 3456 12");
    expect(toDots(ueb("x^-2"))).toBe("1346 35 126 5 36 3456 12 345");
  });

  it("writes a printed fraction with one numeric indicator", () => {
    expect(toDots(ueb("\u00BD"))).toBe("3456 1 34 12");
    expect(toDots(ueb("2\u00BE"))).toBe("3456 12 3456 14 34 145");
  });
});

describe("numbers in UEB text (rules 6.2 to 6.5)", () => {
  it("puts the numeric indicator before a decimal point that begins a number", () => {
    expect(toDots(ueb(".5"))).toBe("3456 256 15");
    expect(toDots(ueb("= .375"))).toBe("5 2356 0 3456 256 14 1245 15");
    expect(toDots(ueb("No.16"))).toBe("6 1345 135 256 3456 1 124"); // a full stop, not a decimal point
  });
  it("keeps a letter apart from the number before it, also after a full stop", () => {
    expect(toDots(ueb("4.b"))).toBe("3456 145 256 56 12");
    expect(toDots(ueb("4.m"))).toBe("3456 145 256 134");
    expect(toDots(ueb("3B"))).toBe("3456 14 6 12");
  });
});

describe("quotation marks and capitals in UEB text (rules 7.6 and 8.5)", () => {
  it("opens and closes quotation marks, straight or curled", () => {
    for (const s of ['"ab"', "\u201Cab\u201D"]) expect(toDots(ueb(s)), s).toBe("236 1 12 356");
    for (const s of ["'ab'", "\u2018ab\u2019"]) expect(toDots(ueb(s)), s).toBe("6 236 1 12 6 356");
    expect(toDots(ueb('a ("b") c'))).toBe("1 0 5 126 236 12 356 5 345 0 14");
  });
  it("keeps the apostrophe", () => {
    for (const s of ["Ohm's", "Ohm\u2019s"]) expect(toDots(ueb(s)), s).toBe("6 135 125 134 3 234");
    expect(toDots(ueb("the 90s' end"))).toContain("234 3 0");
  });
  it("marks a passage of capitals once, from its first word to its last", () => {
    expect(toDots(ueb("BE AT CAFE now"))).toBe("6 6 6 12 15 0 1 2345 0 14 1 124 15 6 3 0 1345 135 2456");
    expect(toDots(ueb("BE AT"))).toBe("6 6 12 15 0 6 6 1 2345");
    // Three points of a diagram are no passage.
    expect(toDots(ueb("A B C"))).toBe("6 1 0 6 12 0 6 14");
  });
});

describe("UEB technical math", () => {
  it("writes a power with the superscript indicator", () => expect(U("x^2")).toBe("1346 35 3456 12"));
  it("writes a quadratic", () => expect(U("x^2 - 4x + 3")).toBe("1346 35 3456 12 5 36 3456 145 1346 5 235 3456 14"));
  it("writes a numeric fraction with one indicator", () => expect(U("1/2")).toBe("3456 1 34 12"));
  it("groups a compound exponent", () => expect(U("x^(n+1)")).toBe("1346 35 126 1345 5 235 3456 1 345"));
  it("adds the grade 1 indicator for a letter a to j after a number", () => expect(U("2a")).toBe("3456 12 56 1"));
  it("writes a general fraction", () => expect(U("x/2")).toBe("12356 1346 46 34 3456 12 23456"));
  it("writes a square root", () => expect(U("sqrt(x)")).toBe("146 1346 346"));
  it("writes names of parameters: Greek, with an index, and any other word", () => {
    expect(U("theta")).toBe("46 1456");
    expect(U("theta_0")).toBe("46 1456 26 3456 245");
    expect(U("v_max")).toBe("1236 26 126 134 1 1346 345");
    expect(U("k_a_b")).toBe("13 26 126 1 26 12 345");
    expect(U("constructor")).toBe("14 135 1345 234 2345 1235 136 14 2345 135 1235");
  });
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
    // The numeric indicator also follows a minus sign at the start of a line (NFB Nemeth Lesson 1, 1.3b).
    expect(toDots(nemethNumber(-5))).toBe("36 3456 26");
  });
  it("needs the numeric indicator after a minus that begins a line or follows a space, nowhere else", () => {
    expect(N("-5x + 2")).toBe("36 3456 26 1346 346 23");
    expect(toDots(nemethEquation("y", parseExpr("-5x + 2")))).toBe("13456 0 46 13 0 36 3456 26 1346 346 23");
    expect(N("x - 5")).toBe("1346 36 26");
    expect(N("(-5 + x)^2")).toBe("12356 36 26 346 1346 23456 45 23");
    expect(N("x^-2")).toBe("1346 45 36 23");
  });
  it("writes names of parameters: Greek, with an index", () => {
    expect(N("theta")).toBe("46 1456");
    expect(N("theta_0")).toBe("46 1456 356");
    expect(N("x_1")).toBe("1346 2");
    // Back to the baseline only when something follows on it.
    expect(N("v_max")).toBe("1236 56 134 1 1346");
    expect(N("v_max + 1")).toBe("1236 56 134 1 1346 5 346 2");
  });
});

describe("formatNumber", () => {
  it("keeps every digit of a whole number and six figures of others", () => {
    expect(formatNumber(1048576)).toBe("1048576");
    expect(formatNumber(1 / 3)).toBe("0.333333");
    expect(formatNumber(2.5)).toBe("2.5");
    expect(formatNumber(0.00001234)).toBe("0.00001234");
    expect(formatNumber(1e21)).toBe("1000000000000000000000");
  });
});

describe("print form of expressions", () => {
  it("keeps the grouping the Braille has", () => {
    expect(printExpr(parseExpr("x^2 - 4x + 3"))).toBe("x^2 - 4x + 3");
    expect(printExpr(parseExpr("x - (y + 1)"))).toBe("x - (y + 1)");
    expect(printExpr(parseExpr("2*3"))).toBe("2*3");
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

  const graph = (expr: string, over: Partial<TactileDocInput> = {}, y: [number, number] = [-5, 5]) =>
    assertTactileDoc({
      schema: TACTILE_SCHEMA_ID,
      id: "g",
      meta: { title: "g", subject: "math.functions" },
      space: { dimensions: 2, x: { min: -5, max: 5 }, y: { min: y[0], max: y[1] }, grid: { major: 1 } },
      elements: [{ id: "f", type: "function", expr }],
      ...over,
    });

  it("keeps ticks far enough apart for a finger, on every paper", () => {
    for (const { doc } of presets().concat([{ category: "functions", doc: graph("80*x", {}, [0, 900]) }]))
      for (const paper of ["letter", "print-small"] as const) {
        const ticks = layoutTactile(doc, { paper }).graphic.items.flatMap((i) => (i.kind === "line" && i.role === "tick" ? [i.points] : []));
        // A tick across the x axis stands upright: both its ends have the same x.
        for (const axis of [0, 1]) {
          const at = ticks.flatMap(([p, q]) => (Math.abs(p![axis]! - q![axis]!) < 1e-9 ? [p![axis]!] : [])).sort((a, b) => a - b);
          for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!, `${doc.id} ${paper}`).toBeGreaterThanOrEqual(5.99);
        }
      }
  });

  it("prints the key points the student hears, for the slider values of the page", () => {
    const doc = graph("x - a", {
      params: [{ id: "a", label: "a", value: 1, min: -4, max: 4, step: 1 }],
      landmarks: [{ id: "p", kind: "custom", at: [3, 2], on: ["f"], say: "P, the harbour." }],
    });
    const points = (params?: Record<string, number>) => layoutTactile(doc, { params }).key.find((k) => k.key === "points")!.print;
    expect(points()).toBe("Big dots, key points: intercept (0, -1); root (1, 0); P, the harbour (3, 2)");
    expect(points({ a: 2 })).toContain("root (2, 0)");
    expect(points({ a: 2 })).not.toContain("root (1, 0)");
  });

  it("draws no line where a curve jumps", () => {
    const lines = (expr: string) => layoutTactile(graph(expr)).graphic.items.filter((i) => i.kind === "line" && i.role === "data").length;
    expect(lines("1/x")).toBe(2);
    expect(lines("sign(x)*3")).toBe(2);
    expect(lines("x")).toBe(1);
  });

  it("names more than 26 key entries without using a letter twice", () => {
    const elements = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, type: "segment" as const, from: [-4, i / 4 - 4] as [number, number], to: [4, i / 4 - 4] as [number, number], label: `a long name ${i}` }));
    const names = layoutTactile(graph("x", { elements })).key.map((k) => k.key);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("AD");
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

  it("prints signs in the PDF as signs or words, never as a question mark", () => {
    const page = { widthMm: 100, heightMm: 100, title: "t", items: [{ kind: "print" as const, at: [1, 1] as [number, number], size: 3, text: "5 \u00D7 10\u00B2 \u00B0C, x \u2260 2, \u03C0 caf\u00E9 (a)" }] };
    expect(new TextDecoder().decode(pagesToPdf([page]))).toContain("(5 \\327 10\\262 \\260C, x not = 2, pi caf\\351 \\(a\\))");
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
