import { dotsOf } from "./cells";
import { BRAILLE, dashPattern, type PageItem, type TactilePage } from "./layout";

/**
 * SVG and PDF from a tactile page. Everything raised is solid black (it swells on swell paper and
 * embosses on graphics embossers); the optional print for sighted helpers is light grey so it
 * does not swell. Braille is drawn as real dots at standard spacing, never as a font, so it
 * prints at the right size on any printer.
 */

/** Centres of the dots of each Braille cell, in mm. `at` is the centre of dot 1 of the first cell. */
export function brailleDots(text: string, at: [number, number]): [number, number][] {
  const out: [number, number][] = [];
  [...text].forEach((ch, i) => {
    const x0 = at[0] + i * BRAILLE.cellWidth;
    for (const d of dotsOf(ch)) {
      const col = d <= 3 ? 0 : 1;
      const row = (d - 1) % 3;
      out.push([x0 + col * BRAILLE.dotSpacing, at[1] + row * BRAILLE.dotSpacing]);
    }
  });
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => (Math.round(v * 100) / 100).toString();

export interface SvgOptions {
  /** Accessible description for screen readers. */
  description?: string;
}

export function pageToSvg(page: TactilePage, options: SvgOptions = {}): string {
  const parts: string[] = [];
  for (const item of page.items) parts.push(svgItem(item));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(page.widthMm)}mm" height="${n(page.heightMm)}mm" viewBox="0 0 ${n(page.widthMm)} ${n(page.heightMm)}" role="img">`,
    `<title>${esc(page.title)}</title>`,
    options.description ? `<desc>${esc(options.description)}</desc>` : "",
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    ...parts,
    `</svg>`,
  ].join("\n");
}

function svgItem(item: PageItem): string {
  switch (item.kind) {
    case "line": {
      const dash = dashPattern(item.style);
      const d = item.points.map((p, i) => `${i ? "L" : "M"}${n(p[0])} ${n(p[1])}`).join(" ") + (item.closed ? " Z" : "");
      return `<path d="${d}" fill="none" stroke="#000" stroke-width="${n(item.width)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(" ")}"` : ""}/>`;
    }
    case "dot":
      return item.hollow
        ? `<circle cx="${n(item.at[0])}" cy="${n(item.at[1])}" r="${n(item.r)}" fill="none" stroke="#000" stroke-width="1"/>`
        : `<circle cx="${n(item.at[0])}" cy="${n(item.at[1])}" r="${n(item.r)}" fill="#000"/>`;
    case "area":
      return `<path d="${item.points.map((p, i) => `${i ? "L" : "M"}${n(p[0])} ${n(p[1])}`).join(" ")} Z" fill="#000"/>`;
    case "braille":
      return `<g aria-hidden="true">${brailleDots(item.text, item.at)
        .map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(BRAILLE.dotDiameter / 2)}" fill="#000"/>`)
        .join("")}</g>`;
    case "print":
      return `<text x="${n(item.at[0])}" y="${n(item.at[1])}" font-family="Arial, Helvetica, sans-serif" font-size="${n(item.size)}" fill="${item.ink === "black" ? "#000" : "#b0b0b0"}">${esc(item.text)}</text>`;
  }
}

// ---------------------------------------------------------------- PDF

const PT = 72 / 25.4;
/** Bezier handle length for a quarter circle. */
const K = 0.5523;

/**
 * A small, dependency free PDF writer: vector paths, filled circles and Helvetica text (no
 * embedded fonts). One PDF page per tactile page, at the real paper size.
 */
export function pagesToPdf(pages: TactilePage[]): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const catalog = add("");
  const pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  for (const page of pages) {
    const stream = pdfStream(page);
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${f(page.widthMm * PT)} ${f(page.heightMm * PT)}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`,
      ),
    );
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Every byte is ASCII (text is sanitised), so string offsets are byte offsets.
  return new TextEncoder().encode(out);
}

const f = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

function pdfStream(page: TactilePage): string {
  const H = page.heightMm;
  const X = (mm: number) => f(mm * PT);
  const Y = (mm: number) => f((H - mm) * PT);
  const ops: string[] = ["1 J 1 j"];
  const circle = (cx: number, cy: number, r: number) => {
    const x = cx;
    const y = cy;
    const k = r * K;
    return [
      `${X(x + r)} ${Y(y)} m`,
      `${X(x + r)} ${Y(y - k)} ${X(x + k)} ${Y(y - r)} ${X(x)} ${Y(y - r)} c`,
      `${X(x - k)} ${Y(y - r)} ${X(x - r)} ${Y(y - k)} ${X(x - r)} ${Y(y)} c`,
      `${X(x - r)} ${Y(y + k)} ${X(x - k)} ${Y(y + r)} ${X(x)} ${Y(y + r)} c`,
      `${X(x + k)} ${Y(y + r)} ${X(x + r)} ${Y(y + k)} ${X(x + r)} ${Y(y)} c`,
    ].join("\n");
  };
  for (const item of page.items) {
    switch (item.kind) {
      case "line": {
        const dash = dashPattern(item.style);
        ops.push(`0 G ${f(item.width * PT)} w [${dash ? dash.map((d) => f(d * PT)).join(" ") : ""}] 0 d`);
        ops.push(item.points.map((p, i) => `${X(p[0])} ${Y(p[1])} ${i ? "l" : "m"}`).join("\n") + (item.closed ? "\nh" : "") + "\nS");
        break;
      }
      case "dot":
        if (item.hollow) ops.push(`0 G ${f(PT)} w [] 0 d\n${circle(item.at[0], item.at[1], item.r)}\nS`);
        else ops.push(`0 g\n${circle(item.at[0], item.at[1], item.r)}\nf`);
        break;
      case "area":
        ops.push(`0 g\n${item.points.map((p, i) => `${X(p[0])} ${Y(p[1])} ${i ? "l" : "m"}`).join("\n")}\nh f`);
        break;
      case "braille":
        ops.push("0 g\n" + brailleDots(item.text, item.at).map(([x, y]) => `${circle(x, y, BRAILLE.dotDiameter / 2)}\nf`).join("\n"));
        break;
      case "print":
        ops.push(`${item.ink === "black" ? "0" : "0.69"} g BT /F1 ${f(item.size * PT * 1.4)} Tf ${X(item.at[0])} ${Y(item.at[1])} Td (${pdfText(item.text)}) Tj ET`);
        break;
    }
  }
  return ops.join("\n");
}

/** Signs the standard PDF fonts do not have, in characters they do have. */
const PLAIN = new Map(
  Object.entries({
    "\u2212": "-", "\u2260": "not =", "\u2264": "<=", "\u2265": ">=", "\u2248": "~", "\u221A": "sqrt ", "\u221E": "infinity", "\u2192": "->", "\u2032": "'", "\u2033": "''", "\u2220": "angle ",
    "\u03A9": "ohm", "\u2126": "ohm", "\u03C0": "pi", "\u03B8": "theta", "\u03B1": "alpha", "\u03B2": "beta", "\u03B3": "gamma", "\u03B4": "delta", "\u0394": "delta ", "\u03BB": "lambda", "\u03BC": "\u00B5",
    "\u03C1": "rho", "\u03C3": "sigma", "\u03C6": "phi", "\u03C9": "omega", "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u2018": "'", "\u2019": "'", "\u201C": '"', "\u201D": '"', "\u22C5": "\u00B7",
  }),
);

/** PDF string literal in the font's WinAnsi encoding: ASCII as it is, accents and signs such as \u00D7, \u00B0 and \u00B2 as octal codes. */
function pdfText(s: string): string {
  return [...s.normalize("NFC")]
    .flatMap((ch) => [...(PLAIN.get(ch) ?? (/[\u2080-\u2089\u2070-\u2079]/.test(ch) ? ch.normalize("NFKD") : ch))])
    .map((ch) => (/[\\()]/.test(ch) ? `\\${ch}` : /[\x20-\x7e]/.test(ch) ? ch : /[\u00A1-\u00FF]/.test(ch) ? `\\${ch.charCodeAt(0).toString(8)}` : "?"))
    .join("");
}
