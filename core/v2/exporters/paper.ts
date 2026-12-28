import { BRAILLE, brailleDots, dashPattern, dotsOf, layoutTactile, pagesToPdf, ueb, type PageItem, type PaperId, type TactilePage } from "@unseen/braille";
import type { TactileDoc } from "@unseen/tactile-schema";
import { compileScene } from "../sceneGraph";

/**
 * Paper exports (Unseen 2.0, items 3.3 to 3.5), all from the checked document, never from a picture.
 *
 * 3.3 Swell paper: only pure black on white, because swell paper raises every dark mark, grey
 *     included. No print text (it would swell too), areas as a hatch a finger can read across.
 * 3.4 Slate and stylus guide: a slate is written from the back, right to left, so every cell is
 *     shown mirrored with its dot numbers, large enough for a sighted helper to follow.
 * 3.5 Glue gun stencil: the diagram at full size in black outline, with numbered circles where a
 *     glue dot marks each key point and boxes where a Braille label goes: a raised diagram made with
 *     a hot glue gun, no special paper.
 */

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function hatch(points: [number, number][], gap = 3): [number, number][][] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const lines: [number, number][][] = [];
  // 45 degree lines clipped to the polygon by scanning: x - y = c.
  for (let c = x0 - y1; c <= x1 - y0; c += gap) {
    const hits: number[] = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[j]!;
      const [bx, by] = points[i]!;
      const fa = ax - ay - c;
      const fb = bx - by - c;
      if ((fa < 0) !== (fb < 0)) hits.push(ay + ((by - ay) * fa) / (fa - fb));
    }
    hits.sort((a, b) => a - b);
    for (let k = 0; k + 1 < hits.length; k += 2) lines.push([[c + hits[k]!, hits[k]!], [c + hits[k + 1]!, hits[k + 1]!]]);
  }
  return lines;
}

/** Swell paper SVG: black on white only. */
export function swellSvg(doc: TactileDoc, options: { paper?: PaperId; params?: Record<string, number> } = {}): string {
  const page = layoutTactile(doc, { paper: options.paper ?? "a4", printText: false, params: options.params }).graphic;
  const parts: string[] = [];
  const path = (pts: [number, number][], closed = false) => pts.map((p, i) => `${i ? "L" : "M"}${n(p[0])} ${n(p[1])}`).join(" ") + (closed ? " Z" : "");
  for (const it of page.items) {
    switch (it.kind) {
      case "line": {
        const dash = dashPattern(it.style);
        parts.push(`<path d="${path(it.points, it.closed)}" fill="none" stroke="#000000" stroke-width="${n(it.width)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(" ")}"` : ""}/>`);
        break;
      }
      case "dot":
        parts.push(it.hollow ? `<circle cx="${n(it.at[0])}" cy="${n(it.at[1])}" r="${n(it.r)}" fill="none" stroke="#000000" stroke-width="1"/>` : `<circle cx="${n(it.at[0])}" cy="${n(it.at[1])}" r="${n(it.r)}" fill="#000000"/>`);
        break;
      case "area":
        for (const h of hatch(it.points)) parts.push(`<path d="${path(h)}" stroke="#000000" stroke-width="0.6" fill="none"/>`);
        break;
      case "braille":
        for (const [x, y] of brailleDots(it.text, it.at)) parts.push(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(BRAILLE.dotDiameter / 2)}" fill="#000000"/>`);
        break;
      case "print":
        break;
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(page.widthMm)}mm" height="${n(page.heightMm)}mm" viewBox="0 0 ${n(page.widthMm)} ${n(page.heightMm)}" role="img">`,
    `<title>${esc(page.title)} (swell paper)</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    ...parts,
    `</svg>`,
  ].join("\n");
}

/** Every colour an SVG uses, for the black and white check. */
export const svgColours = (svg: string) => new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{3,8}|[a-z]+)"/g)].map((m) => m[1]!.toLowerCase()));

/** The lines to write with a slate: the title, then every Braille caption of the scene. */
export function slateLines(doc: TactileDoc): { print: string; braille: string }[] {
  const scene = compileScene(doc);
  const lines = [{ print: doc.meta.title, braille: ueb(doc.meta.title) }];
  for (const item of scene.items) if (item.brailleCaption && item.kind !== "axis") lines.push({ print: item.brailleCaption, braille: ueb(item.brailleCaption) });
  return lines.filter((l) => l.braille.trim());
}

/** A cell as written from the back: dots 1, 2, 3 trade places with 4, 5, 6. */
export const mirrorDots = (dots: readonly number[]) => dots.map((d) => (d <= 3 ? d + 3 : d - 3)).sort((a, b) => a - b);

/** Slate and stylus guide PDF: each line mirrored, right to left, with dot numbers. A4 portrait. */
export function slateGuidePdf(doc: TactileDoc): Uint8Array {
  const W = 210;
  const H = 297;
  const cellW = 14;
  const dot = 4;
  const pages: TactilePage[] = [];
  let items: PageItem[] = [];
  let y = 0;
  const newPage = () => {
    if (items.length) pages.push({ widthMm: W, heightMm: H, title: `${doc.meta.title}: slate guide`, items });
    items = [
      { kind: "print", at: [15, 16], text: `${doc.meta.title}: slate and stylus guide`, size: 5, ink: "black" },
      { kind: "print", at: [15, 24], text: "Mirrored: write right to left from the back. Numbers show which dots to punch.", size: 3.2, ink: "black" },
    ];
    y = 38;
  };
  newPage();
  for (const line of slateLines(doc)) {
    const cells = [...line.braille];
    const perRow = Math.floor((W - 30) / cellW);
    for (let start = 0; start < cells.length; start += perRow) {
      if (y + 30 > H - 10) newPage();
      if (start === 0) items.push({ kind: "print", at: [15, y], text: line.print, size: 3.5, ink: "black" });
      const row = cells.slice(start, start + perRow);
      row.forEach((ch, i) => {
        // Right to left: the first cell is on the right.
        const x0 = W - 15 - (i + 1) * cellW + 3;
        const filled = new Set(mirrorDots(dotsOf(ch)));
        for (let d = 1; d <= 6; d++) {
          const col = d <= 3 ? 0 : 1;
          const r = (d - 1) % 3;
          const at: [number, number] = [x0 + col * dot, y + 6 + r * dot];
          items.push({ kind: "dot", at, r: filled.has(d) ? 1.3 : 0.6, role: "point", hollow: !filled.has(d) });
        }
        const nums = [...filled].join("");
        if (nums) items.push({ kind: "print", at: [x0 - 1, y + 21], text: nums, size: 2.4, ink: "black" });
      });
      y += 30;
    }
  }
  newPage();
  return pagesToPdf(pages);
}

/** Glue gun stencil PDF: the diagram in outline at full size, numbered glue dots and label boxes, then a key. */
export function glueStencilPdf(doc: TactileDoc, options: { paper?: PaperId; params?: Record<string, number> } = {}): Uint8Array {
  const page = layoutTactile(doc, { paper: options.paper ?? "a4", printText: false, params: options.params }).graphic;
  const items: PageItem[] = [];
  const notes: string[] = [];
  let k = 0;
  for (const it of page.items) {
    switch (it.kind) {
      case "line":
        items.push({ ...it, width: Math.max(0.5, it.width * 0.5) });
        break;
      case "dot":
        if (it.role === "landmark" || it.role === "point") {
          k++;
          items.push({ kind: "dot", at: it.at, r: 3, role: it.role, hollow: true }, { kind: "print", at: [it.at[0] + 4, it.at[1] - 3], text: String(k), size: 3, ink: "black" });
          notes.push(`${k}: one large glue dot.`);
        }
        break;
      case "area":
        items.push({ kind: "line", points: it.points, closed: true, width: 0.4, style: "dotted", role: "outline" });
        break;
      case "braille": {
        const w = [...it.text].length * BRAILLE.cellWidth;
        items.push({ kind: "line", points: [it.at, [it.at[0] + w, it.at[1]], [it.at[0] + w, it.at[1] + 7], [it.at[0], it.at[1] + 7]], closed: true, width: 0.3, style: "dashed", role: "outline" });
        break;
      }
      case "print":
        break;
    }
  }
  items.push({ kind: "print", at: [12, page.heightMm - 6], text: "Glue stencil: trace solid lines with a steady bead, dashed with short beads, dotted with dots. Boxes: stick Braille labels.", size: 2.6, ink: "black" });
  const key: TactilePage = {
    widthMm: page.widthMm,
    heightMm: page.heightMm,
    title: `${doc.meta.title}: glue key`,
    items: [
      { kind: "print", at: [15, 18], text: `${doc.meta.title}: glue gun stencil key`, size: 5, ink: "black" },
      ...["Put the stencil under thin card or tape it to the back of the sheet.", "Let each bead cool for a minute before touching.", ...notes].map((t, i) => ({ kind: "print" as const, at: [15, 32 + i * 8] as [number, number], text: t, size: 3.4, ink: "black" as const })),
    ],
  };
  return pagesToPdf([{ ...page, title: `${doc.meta.title}: glue stencil`, items }, key]);
}
