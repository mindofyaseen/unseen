/**
 * Refreshable Braille displays over HID (F28, ADR-056), the pure half.
 *
 * Modern displays (and every display that works with iOS and Windows 11 without a vendor driver)
 * speak the HID Braille Display usage page, 0x41. The browser's WebHID API hands over the device's
 * collections and report layouts; this module finds the cells and keys in them, builds the output
 * report that raises the dots and reads the input report into key names. It never touches a device,
 * so it is unit tested with plain objects shaped like WebHID's.
 */

export const BRAILLE_PAGE = 0x41;

/** Usage IDs on the Braille Display page (HID Usage Tables). */
export const BRAILLE_USAGE = {
  display: 0x01,
  row: 0x02,
  cell8: 0x03,
  cell6: 0x04,
  cellCount: 0x05,
  routerSet1: 0xfa,
  routerKey: 0x100,
  buttons: 0x200,
  dot1: 0x201,
  dot8: 0x208,
  space: 0x209,
  leftSpace: 0x20a,
  rightSpace: 0x20b,
  joystickCenter: 0x210,
  joystickUp: 0x211,
  joystickDown: 0x212,
  joystickLeft: 0x213,
  joystickRight: 0x214,
  dpadCenter: 0x215,
  dpadUp: 0x216,
  dpadDown: 0x217,
  dpadLeft: 0x218,
  dpadRight: 0x219,
  panLeft: 0x21a,
  panRight: 0x21b,
  rockerUp: 0x21c,
  rockerDown: 0x21d,
  rockerPress: 0x21e,
} as const;

/** Key names a student can press, by usage. Dots are "dot1" to "dot8". */
const KEY_NAMES: Record<number, string> = {
  [BRAILLE_USAGE.space]: "space",
  [BRAILLE_USAGE.leftSpace]: "leftSpace",
  [BRAILLE_USAGE.rightSpace]: "rightSpace",
  [BRAILLE_USAGE.joystickCenter]: "select",
  [BRAILLE_USAGE.joystickUp]: "up",
  [BRAILLE_USAGE.joystickDown]: "down",
  [BRAILLE_USAGE.joystickLeft]: "left",
  [BRAILLE_USAGE.joystickRight]: "right",
  [BRAILLE_USAGE.dpadCenter]: "select",
  [BRAILLE_USAGE.dpadUp]: "up",
  [BRAILLE_USAGE.dpadDown]: "down",
  [BRAILLE_USAGE.dpadLeft]: "left",
  [BRAILLE_USAGE.dpadRight]: "right",
  [BRAILLE_USAGE.panLeft]: "panLeft",
  [BRAILLE_USAGE.panRight]: "panRight",
  [BRAILLE_USAGE.rockerUp]: "up",
  [BRAILLE_USAGE.rockerDown]: "down",
  [BRAILLE_USAGE.rockerPress]: "select",
};
for (let d = 1; d <= 8; d++) KEY_NAMES[BRAILLE_USAGE.dot1 + d - 1] = `dot${d}`;

/** The parts of WebHID's HIDReportItem this driver reads. Usages are extended: page << 16 | id. */
export interface HidItem {
  usages?: number[];
  usageMinimum?: number;
  usageMaximum?: number;
  isRange?: boolean;
  reportSize?: number;
  reportCount?: number;
}
export interface HidReport {
  reportId?: number;
  items?: HidItem[];
}
export interface HidCollection {
  usagePage?: number;
  usage?: number;
  children?: HidCollection[];
  inputReports?: HidReport[];
  outputReports?: HidReport[];
}

export interface BrailleLayout {
  cells: number;
  /** Eight dot or six dot cells. */
  dots: 8 | 6;
  output: { reportId: number; bytes: number; cellOffset: number; cellBits: number };
  /** Each input report: key and router bits by bit offset. */
  inputs: { reportId: number; keys: { bit: number; name: string }[]; routers: { bit: number; cell: number }[] }[];
}

const ext = (id: number) => (BRAILLE_PAGE << 16) | id;
const usagesOf = (item: HidItem, count: number): number[] => {
  if (item.isRange && item.usageMinimum !== undefined && item.usageMaximum !== undefined)
    return Array.from({ length: count }, (_, i) => Math.min(item.usageMaximum!, item.usageMinimum! + i));
  const u = item.usages ?? [];
  // A single usage repeats for every field; a list gives one per field, the last repeating.
  return Array.from({ length: count }, (_, i) => u[Math.min(i, u.length - 1)] ?? -1);
};

function* walk(c: HidCollection): Generator<HidCollection> {
  yield c;
  for (const k of c.children ?? []) yield* walk(k);
}

/** Is this one of the device's top level collections a Braille display? (the filter WebHID asks for) */
export const isBrailleCollection = (c: HidCollection) => c.usagePage === BRAILLE_PAGE && c.usage === BRAILLE_USAGE.display;

/**
 * Find the cells and the keys in a device's collections. Returns null when there is no Braille
 * output report: the device is then not a display this driver can write to.
 */
export function brailleLayout(collections: readonly HidCollection[]): BrailleLayout | null {
  let output: BrailleLayout["output"] | null = null;
  let cells = 0;
  let dots: 8 | 6 = 8;
  const inputs: BrailleLayout["inputs"] = [];
  const seenOut = new Set<number>();
  const seenIn = new Set<number>();
  for (const top of collections)
    for (const c of walk(top)) {
      for (const r of c.outputReports ?? []) {
        if (output || seenOut.has(r.reportId ?? 0)) continue;
        seenOut.add(r.reportId ?? 0);
        let bit = 0;
        for (const item of r.items ?? []) {
          const size = item.reportSize ?? 0;
          const count = item.reportCount ?? 0;
          const u = usagesOf(item, 1)[0];
          if (!output && (u === ext(BRAILLE_USAGE.cell8) || u === ext(BRAILLE_USAGE.cell6)) && size === 8 && bit % 8 === 0) {
            output = { reportId: r.reportId ?? 0, bytes: 0, cellOffset: bit / 8, cellBits: size };
            cells = count;
            dots = u === ext(BRAILLE_USAGE.cell6) ? 6 : 8;
          }
          bit += size * count;
        }
        if (output) output.bytes = Math.ceil(bit / 8);
      }
      for (const r of c.inputReports ?? []) {
        if (seenIn.has(r.reportId ?? 0)) continue;
        seenIn.add(r.reportId ?? 0);
        const entry: BrailleLayout["inputs"][number] = { reportId: r.reportId ?? 0, keys: [], routers: [] };
        let bit = 0;
        for (const item of r.items ?? []) {
          const size = item.reportSize ?? 0;
          const count = item.reportCount ?? 0;
          if (size === 1) {
            const us = usagesOf(item, count);
            let router = 0;
            us.forEach((u, i) => {
              if (u === ext(BRAILLE_USAGE.routerKey)) entry.routers.push({ bit: bit + i, cell: router++ });
              else if (u >> 16 === BRAILLE_PAGE && KEY_NAMES[u & 0xffff]) entry.keys.push({ bit: bit + i, name: KEY_NAMES[u & 0xffff]! });
            });
          }
          bit += size * count;
        }
        if (entry.keys.length || entry.routers.length) inputs.push(entry);
      }
    }
  if (!output || cells < 1) return null;
  return { cells, dots, output, inputs };
}

/** Unicode Braille (U+2800 to U+28FF) to cell bytes: the Unicode dot bits are the HID dot bits. */
export function cellBytes(text: string, cells: number, dots: 8 | 6 = 8): Uint8Array {
  const out = new Uint8Array(cells);
  const chars = [...text];
  for (let i = 0; i < cells && i < chars.length; i++) {
    const cp = chars[i]!.codePointAt(0)!;
    const v = cp >= 0x2800 && cp <= 0x28ff ? cp - 0x2800 : 0;
    out[i] = dots === 6 ? v & 0x3f : v;
  }
  return out;
}

/** The output report that shows `text` (Unicode Braille), padded with blank cells. */
export function outputReport(layout: BrailleLayout, text: string): { reportId: number; data: Uint8Array } {
  const data = new Uint8Array(layout.output.bytes);
  data.set(cellBytes(text, layout.cells, layout.dots), layout.output.cellOffset);
  return { reportId: layout.output.reportId, data };
}

/** The keys held down and the router keys pressed in one input report. */
export function readInput(layout: BrailleLayout, reportId: number, data: Uint8Array): { keys: string[]; routers: number[] } {
  const entry = layout.inputs.find((i) => i.reportId === reportId);
  if (!entry) return { keys: [], routers: [] };
  const on = (bit: number) => ((data[bit >> 3] ?? 0) >> (bit & 7)) & 1;
  return { keys: [...new Set(entry.keys.filter((k) => on(k.bit)).map((k) => k.name))], routers: entry.routers.filter((r) => on(r.bit)).map((r) => r.cell) };
}

export type DisplayAction = { kind: "router"; cell: number } | { kind: "pan"; dir: -1 | 1 } | { kind: "key"; key: "left" | "right" | "up" | "down" | "select" };

/**
 * What a press means in Explore: a router key moves the cursor to that cell, pan keys and the
 * joystick move left and right, up and down step between key points, select says where you are.
 * Fires on the press, not on the release (an empty report).
 */
export function displayAction(pressed: { keys: string[]; routers: number[] }): DisplayAction | null {
  if (pressed.routers.length) return { kind: "router", cell: pressed.routers[0]! };
  const k = pressed.keys;
  if (k.includes("panLeft")) return { kind: "pan", dir: -1 };
  if (k.includes("panRight")) return { kind: "pan", dir: 1 };
  for (const key of ["left", "right", "up", "down", "select"] as const) if (k.includes(key)) return { kind: "key", key };
  return null;
}

/** The x a router key over `cell` points at, when the line shows x from `xMin` to `xMax` on `cells` cells. */
export function routerToX(cell: number, cells: number, xMin: number, xMax: number): number {
  const columns = cells * 2;
  const centre = Math.min(columns - 1, cell * 2 + 0.5);
  return xMin + ((xMax - xMin) * centre) / (columns - 1 || 1);
}
