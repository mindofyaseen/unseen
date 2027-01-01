import { BLANK, BRAILLE, PAPERS, presetBrfSize, toAsciiBraille, ueb, wrapBraille, type PageItem, type TactilePage } from "@unseen/braille";
import { CONCEPT_LABEL } from "../catalog";
import { nodeName, resolveNode, type CloudGraph } from "../graph";

/**
 * Braille plan card: the student's cloud plan as a short page to take home or to class. Print
 * lines come first, then uncontracted UEB (grade 1, what the braille package supports), then a
 * BRF file for a text embosser or a refreshable display and tactile pages for a PDF of dots.
 */

export const EMPTY_PLAN_LINE = "Your plan is empty. Choose a mission or add a part first.";

/** Page edge in millimetres, the same as the key pages of a tactile graphic. */
const MARGIN = 12;

/** The print lines of the card: a title line, each part, then each link. */
export function planCardLines(graph: CloudGraph, title = "My cloud plan"): string[] {
  const head = title.trim() || "My cloud plan";
  if (graph.nodes.length === 0) return [head, EMPTY_PLAN_LINE];
  const names = new Map<string, string>();
  const parts: string[] = [];
  for (const n of graph.nodes) {
    const r = resolveNode(n);
    if (!r) {
      names.set(n.id, n.label ?? n.id);
      parts.push(n.label ?? n.id);
      continue;
    }
    const name = nodeName(r);
    names.set(n.id, name);
    if (r.kind === "service") {
      const what = `${r.service.name}, ${CONCEPT_LABEL[r.service.concept]}`;
      parts.push(name === r.service.name ? what : `${name}: ${what}`);
    } else {
      parts.push(name === r.actor.name ? r.actor.name : `${name}: ${r.actor.name.toLowerCase()}`);
    }
  }
  const links = graph.edges.map((e) => `${names.get(e.from) ?? e.from} to ${names.get(e.to) ?? e.to}`);
  const count = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
  return [
    `${head}. ${count(parts.length, "part")} and ${count(links.length, "link")}.`,
    "Parts",
    ...parts,
    ...(links.length ? ["Links", ...links] : ["No links yet."]),
  ];
}

export interface PlanCard {
  /** The print lines, for speech and for the grey print under each Braille line. */
  lines: string[];
  /** North American ASCII Braille, pages split by a form feed, lines ending in CR LF. */
  brf: string;
  /** Tactile pages for pagesToPdf or pageToSvg. */
  pages: TactilePage[];
}

export interface PlanCardOptions {
  /** BRF paper preset from the braille package. Defaults to 11 by 11.5 inch Braille paper. */
  brfPreset?: "text-11x11" | "text-a4";
  /** PDF paper. Defaults to US Letter. */
  paper?: "letter" | "a4";
  /** Grey print under each Braille line for a sighted teacher. Defaults to true. */
  printText?: boolean;
}

/** The card as BRF and as tactile pages, from the same print lines. */
export function planCard(graph: CloudGraph, title = "My cloud plan", options: PlanCardOptions = {}): PlanCard {
  const lines = planCardLines(graph, title);
  const braille = lines.map((l) => ueb(l));

  const size = presetBrfSize(options.brfPreset ?? "text-11x11");
  const brfLines = braille.flatMap((b) => wrapBraille(b, size.cells));
  const brfPages: string[] = [];
  for (let i = 0; i < brfLines.length; i += size.lines) brfPages.push(brfLines.slice(i, i + size.lines).map(toAsciiBraille).join("\r\n"));
  const brf = `${brfPages.join("\r\n\f")}\r\n`;

  const paper = PAPERS[options.paper ?? "letter"];
  const printText = options.printText ?? true;
  const W = paper.width;
  const H = paper.height;
  const maxCells = Math.floor((W - 2 * MARGIN) / BRAILLE.cellWidth);
  const wrapped: { braille: string; print?: string }[] = [];
  braille.forEach((b, i) => wrapBraille(b, maxCells).forEach((p, j) => wrapped.push({ braille: p, print: j === 0 ? lines[i] : undefined })));
  const step = printText ? BRAILLE.lineHeight + 5 : BRAILLE.lineHeight;
  const perPage = Math.max(1, Math.floor((H - 2 * MARGIN) / step));
  const pages: TactilePage[] = [];
  for (let i = 0; i < wrapped.length; i += perPage) {
    const items: PageItem[] = [];
    wrapped.slice(i, i + perPage).forEach((line, row) => {
      const y = MARGIN + row * step;
      if (line.braille.replaceAll(BLANK, "").length) items.push({ kind: "braille", role: "label", at: [MARGIN, y], text: line.braille });
      if (printText && line.print) items.push({ kind: "print", at: [MARGIN, y + 9], text: line.print, size: 3.2 });
    });
    pages.push({ widthMm: W, heightMm: H, title: `${title.trim() || "My cloud plan"}, Braille card`, items });
  }
  return { lines, brf, pages };
}
