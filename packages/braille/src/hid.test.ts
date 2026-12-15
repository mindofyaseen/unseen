import { describe, expect, it } from "vitest";
import { BRAILLE_PAGE, brailleLayout, cellBytes, displayAction, isBrailleCollection, outputReport, readInput, routerToX, type HidCollection } from "./hid";

const u = (id: number) => (BRAILLE_PAGE << 16) | id;

/** A 40 cell display shaped like WebHID reports it: dots, space and pan keys, padding, then routers. */
const DEVICE: HidCollection[] = [
  {
    usagePage: BRAILLE_PAGE,
    usage: 0x01,
    children: [
      {
        usagePage: BRAILLE_PAGE,
        usage: 0x02,
        outputReports: [{ reportId: 2, items: [{ usages: [u(0x03)], reportSize: 8, reportCount: 40 }] }],
      },
    ],
    inputReports: [
      {
        reportId: 1,
        items: [
          { isRange: true, usageMinimum: u(0x201), usageMaximum: u(0x208), reportSize: 1, reportCount: 8 },
          { usages: [u(0x209), u(0x21a), u(0x21b)], reportSize: 1, reportCount: 3 },
          { usages: [], reportSize: 1, reportCount: 5 },
          { usages: [u(0x100)], reportSize: 1, reportCount: 40 },
        ],
      },
    ],
  },
];

describe("HID Braille displays (F28)", () => {
  it("finds the cells and keys of a display", () => {
    expect(isBrailleCollection(DEVICE[0]!)).toBe(true);
    const layout = brailleLayout(DEVICE)!;
    expect(layout.cells).toBe(40);
    expect(layout.dots).toBe(8);
    expect(layout.output).toEqual({ reportId: 2, bytes: 40, cellOffset: 0, cellBits: 8 });
    expect(layout.inputs[0]!.keys.map((k) => k.name)).toEqual(["dot1", "dot2", "dot3", "dot4", "dot5", "dot6", "dot7", "dot8", "space", "panLeft", "panRight"]);
    expect(layout.inputs[0]!.routers).toHaveLength(40);
    expect(layout.inputs[0]!.routers[0]!.bit).toBe(16);
  });

  it("refuses a device with no Braille cells", () => {
    expect(brailleLayout([{ usagePage: 0x01, usage: 0x06, outputReports: [{ reportId: 0, items: [{ usages: [0x80001], reportSize: 1, reportCount: 5 }] }] }])).toBeNull();
  });

  it("turns Unicode Braille into dot bytes", () => {
    expect([...cellBytes("⠁⣿x", 4)]).toEqual([0x01, 0xff, 0, 0]);
    expect([...cellBytes("⣿", 1, 6)]).toEqual([0x3f]);
    const r = outputReport(brailleLayout(DEVICE)!, "⠃⠇");
    expect(r.reportId).toBe(2);
    expect(r.data.length).toBe(40);
    expect([...r.data.slice(0, 3)]).toEqual([0x03, 0x07, 0]);
  });

  it("reads keys and router presses", () => {
    const layout = brailleLayout(DEVICE)!;
    const data = new Uint8Array(8);
    data[1] = 0b0000_0010; // bit 9: pan left
    expect(readInput(layout, 1, data)).toEqual({ keys: ["panLeft"], routers: [] });
    expect(displayAction(readInput(layout, 1, data))).toEqual({ kind: "pan", dir: -1 });
    const r = new Uint8Array(8);
    r[2] = 0b0000_1000; // bit 19: router 3
    expect(displayAction(readInput(layout, 1, r))).toEqual({ kind: "router", cell: 3 });
    expect(displayAction(readInput(layout, 1, new Uint8Array(8)))).toBeNull();
    expect(readInput(layout, 9, data)).toEqual({ keys: [], routers: [] });
  });

  it("maps a router cell to a point on the x axis", () => {
    expect(routerToX(0, 40, -5, 5)).toBeCloseTo(-5 + 10 * (0.5 / 79));
    expect(routerToX(39, 40, -5, 5)).toBeCloseTo(-5 + 10 * (78.5 / 79));
  });
});
