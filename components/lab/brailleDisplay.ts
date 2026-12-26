"use client";

import {
  BRAILLE_PAGE,
  brailleLayout,
  displayAction,
  isBrailleCollection,
  outputReport,
  readInput,
  type BrailleLayout,
  type DisplayAction,
  type HidCollection,
} from "@unseen/braille";

/**
 * A refreshable Braille display connected straight to the page over WebHID (F28, ADR-056).
 * Chrome and Edge on desktop only, after the student picks the display in the browser's own
 * chooser. The screen reader keeps its own connection for everything else; this one only shows
 * the curve line and reads the display's keys while Explore is open.
 */

type HidDevice = {
  productName: string;
  opened: boolean;
  collections: HidCollection[];
  open: () => Promise<void>;
  close: () => Promise<void>;
  sendReport: (reportId: number, data: Uint8Array) => Promise<void>;
  addEventListener: (
    type: "inputreport",
    fn: (e: { reportId: number; data: DataView }) => void,
  ) => void;
  removeEventListener: (
    type: "inputreport",
    fn: (e: { reportId: number; data: DataView }) => void,
  ) => void;
};
type HidLost = (e: { device: HidDevice }) => void;
type Hid = {
  requestDevice: (o: {
    filters: { usagePage: number }[];
  }) => Promise<HidDevice[]>;
  addEventListener?: (type: "disconnect", fn: HidLost) => void;
  removeEventListener?: (type: "disconnect", fn: HidLost) => void;
};

const hid = (): Hid | null =>
  typeof navigator !== "undefined" && "hid" in navigator
    ? (navigator as unknown as { hid: Hid }).hid
    : null;

/** True when this browser can talk to a display directly (Chrome or Edge on a computer). */
export const canUseHid = () => hid() !== null;

export interface BrailleDisplay {
  name: string;
  cells: number;
  show: (line: string) => Promise<void>;
  close: () => Promise<void>;
}

/**
 * Ask the student to pick a display, open it and start reading its keys. `onLost` runs once if the
 * display is unplugged or switched off, at once rather than at the next write.
 */
export async function connectBrailleDisplay(
  onAction: (a: DisplayAction) => void,
  onLost: () => void,
): Promise<BrailleDisplay> {
  const api = hid();
  if (!api)
    throw new Error(
      "This browser cannot connect to a display directly. Use Chrome or Edge on a computer, or keep using your screen reader.",
    );
  const [device] = await api.requestDevice({
    filters: [{ usagePage: BRAILLE_PAGE }],
  });
  if (!device) throw new Error("No display was chosen.");
  if (!device.opened) await device.open();
  const layout: BrailleLayout | null = brailleLayout(
    device.collections.filter(isBrailleCollection).length
      ? device.collections.filter(isBrailleCollection)
      : device.collections,
  );
  if (!layout) {
    await device.close();
    throw new Error(
      `${device.productName || "This device"} has no Braille cells this page can write to.`,
    );
  }
  let last = "";
  const listener = (e: { reportId: number; data: DataView }) => {
    const pressed = readInput(
      layout,
      e.reportId,
      new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength),
    );
    const key = `${pressed.keys.join()}|${pressed.routers.join()}`;
    // Act once per press: a held key repeats the same report, and the release is an empty one.
    if (key === last) return;
    last = key;
    const action = displayAction(pressed);
    if (action) onAction(action);
  };
  device.addEventListener("inputreport", listener);
  const stop = () => {
    device.removeEventListener("inputreport", listener);
    api.removeEventListener?.("disconnect", lost);
  };
  const lost: HidLost = (e) => {
    if (e.device !== device) return;
    stop();
    onLost();
  };
  api.addEventListener?.("disconnect", lost);
  let shown = "";
  return {
    name: device.productName || "Braille display",
    cells: layout.cells,
    async show(line: string) {
      if (line === shown) return;
      shown = line;
      const r = outputReport(layout, line);
      await device.sendReport(r.reportId, r.data);
    },
    async close() {
      stop();
      await device.close().catch(() => {});
    },
  };
}
