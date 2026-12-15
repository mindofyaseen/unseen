import type { KeyEntry, PaperId } from "./layout";
import { wrapBraille } from "./layout";
import { ueb } from "./ueb";

/**
 * Embosser and swell form presets (F32, ADR-057). A preset is the layout options and the file a
 * device wants, so a teacher picks "Swell paper, Letter" or "Graphics embosser, A4" instead of
 * learning what each machine needs. Text embossers get a BRF file (North American ASCII Braille)
 * sized from the paper with standard cell and line spacing.
 */

export type DeviceKind = "swell" | "graphics-embosser" | "text-embosser";

export interface DevicePreset {
  id: string;
  label: string;
  kind: DeviceKind;
  paper: Extract<PaperId, "letter" | "a4">;
  /** Grey print for sighted helpers. Off for graphics embossers, which emboss grey as low dots. */
  printText: boolean;
  /** What to download: the PDF for swell paper and graphics embossers (printed through the driver), BRF for text embossers. */
  file: "pdf" | "brf";
  /** One line of advice, read with the preset. */
  advice: string;
}

export const DEVICE_PRESETS: readonly DevicePreset[] = [
  {
    id: "swell-letter",
    label: "Swell paper, US Letter",
    kind: "swell",
    paper: "letter",
    printText: true,
    file: "pdf",
    advice: "Print the PDF at 100 percent (no fit to page) with a laser printer or photocopier on swell paper, then run it through the heater. Light grey print stays flat.",
  },
  {
    id: "swell-a4",
    label: "Swell paper, A4",
    kind: "swell",
    paper: "a4",
    printText: true,
    file: "pdf",
    advice: "Print the PDF at 100 percent (no fit to page) with a laser printer or photocopier on swell paper, then run it through the heater. Light grey print stays flat.",
  },
  {
    id: "graphics-letter",
    label: "Graphics embosser, US Letter",
    kind: "graphics-embosser",
    paper: "letter",
    printText: false,
    file: "pdf",
    advice: "Print the PDF through the embosser's own printer driver at 100 percent. Grey print is left out, because graphics embossers raise grey as low dots.",
  },
  {
    id: "graphics-a4",
    label: "Graphics embosser, A4",
    kind: "graphics-embosser",
    paper: "a4",
    printText: false,
    file: "pdf",
    advice: "Print the PDF through the embosser's own printer driver at 100 percent. Grey print is left out, because graphics embossers raise grey as low dots.",
  },
  {
    id: "text-11x11",
    label: "Text embosser, 11 by 11.5 inch Braille paper (key as BRF)",
    kind: "text-embosser",
    paper: "letter",
    printText: false,
    file: "brf",
    advice: "Send the BRF file to the embosser for the key pages. A text embosser cannot draw the graphic: emboss it on a graphics embosser or swell paper.",
  },
  {
    id: "text-a4",
    label: "Text embosser, A4 Braille paper (key as BRF)",
    kind: "text-embosser",
    paper: "a4",
    printText: false,
    file: "brf",
    advice: "Send the BRF file to the embosser for the key pages. A text embosser cannot draw the graphic: emboss it on a graphics embosser or swell paper.",
  },
];

/** Braille paper for BRF, portrait, in millimetres. */
const BRF_PAPER: Record<string, { width: number; height: number }> = {
  "text-11x11": { width: 279.4, height: 292.1 },
  "text-a4": { width: 210, height: 297 },
};

/** Cells per line and lines per page with standard spacing (6.2 mm cells, 10 mm lines) and 12.7 mm margins. */
export function brfPageSize(width: number, height: number): { cells: number; lines: number } {
  const margin = 12.7;
  return { cells: Math.floor((width - 2 * margin) / 6.2), lines: Math.floor((height - 2 * margin) / 10) };
}

/** North American ASCII Braille, indexed by the six dot bits (dot 1 is 1, dot 6 is 32). */
const ASCII_BRAILLE = " A1B'K2L@CIF/MSP\"E3H9O6R^DJG>NTQ,*5<-U8V.%[$+X!&;:4\\0Z7(_?W]#Y)=";

/** Unicode Braille to ASCII Braille. Dots 7 and 8 are dropped: BRF is six dot. */
export function toAsciiBraille(text: string): string {
  return [...text]
    .map((ch) => {
      const cp = ch.codePointAt(0)!;
      if (cp >= 0x2800 && cp <= 0x28ff) return ASCII_BRAILLE[(cp - 0x2800) & 0x3f]!;
      return ch === "\n" ? "\n" : " ";
    })
    .join("");
}

/**
 * The key pages as a BRF file: the title, then each key entry, wrapped to the paper's cells per
 * line and broken into pages with a form feed. Lines end in CR LF, as embossers expect.
 */
export function keyToBrf(title: string, key: readonly KeyEntry[], size: { cells: number; lines: number }): string {
  const lines: string[] = [...wrapBraille(ueb(title), size.cells), ""];
  for (const k of key) lines.push(...wrapBraille(k.braille, size.cells));
  const pages: string[] = [];
  for (let i = 0; i < lines.length; i += size.lines) pages.push(lines.slice(i, i + size.lines).map(toAsciiBraille).join("\r\n"));
  return `${pages.join("\r\n\f")}\r\n`;
}

/** The BRF page size for a text embosser preset. */
export function presetBrfSize(id: string): { cells: number; lines: number } {
  const p = BRF_PAPER[id] ?? BRF_PAPER["text-11x11"]!;
  return brfPageSize(p.width, p.height);
}
