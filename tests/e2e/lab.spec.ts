import { expect, test } from "@playwright/test";
import { answer, openTool, shown } from "./helpers";

/** Failure rehearsals in the Diagram Lab (P7): each one keeps the learner's place and says what is true. */

test("a Braille display unplugged mid-lesson is said at once, and the line on screen stays", async ({ page }) => {
  // A HID display of 20 cells, as Chrome reports one: enough of the report layout to be recognised.
  await page.addInitScript(() => {
    const P = 0x41 << 16;
    type Lost = (e: { device: unknown }) => void;
    const w = window as unknown as { __sent: number[][]; __press: (cell: number) => void; __unplug: () => void };
    w.__sent = [];
    let input: ((e: { reportId: number; data: DataView }) => void) | null = null;
    const lost = new Set<Lost>();
    const device = {
      productName: "Test Display 20",
      opened: false,
      collections: [
        {
          usagePage: 0x41,
          usage: 0x01,
          outputReports: [{ reportId: 2, items: [{ usages: [P | 0x03], reportSize: 8, reportCount: 20 }] }],
          inputReports: [{ reportId: 1, items: [{ usages: [P | 0x100], reportSize: 1, reportCount: 20 }] }],
          children: [],
        },
      ],
      open: async () => void (device.opened = true),
      close: async () => void (device.opened = false),
      sendReport: async (_id: number, data: Uint8Array) => void w.__sent.push([...data]),
      addEventListener: (_t: string, fn: typeof input) => void (input = fn),
      removeEventListener: () => void (input = null),
    };
    Object.defineProperty(navigator, "hid", {
      value: {
        requestDevice: async () => [device],
        addEventListener: (_t: string, fn: Lost) => void lost.add(fn),
        removeEventListener: (_t: string, fn: Lost) => void lost.delete(fn),
      },
    });
    w.__press = (cell) => {
      const bytes = new Uint8Array(3);
      bytes[cell >> 3] = 1 << (cell & 7);
      input?.({ reportId: 1, data: new DataView(bytes.buffer) });
    };
    w.__unplug = () => [...lost].forEach((fn) => fn({ device }));
  });
  type Rig = { __sent: number[][]; __press: (cell: number) => void; __unplug: () => void };
  await page.goto("/explore?preset=preset-cubic");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await openTool(page, /^Braille line/);
  await page.getByRole("button", { name: "Connect a Braille display" }).click();
  await expect(shown(page, /Test Display 20, 20 cells/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as Rig).__sent.at(-1)?.length)).toBe(20);
  // A router key moves the point there, so the display shows a new line.
  const before = await page.evaluate(() => (window as unknown as Rig).__sent.length);
  await page.evaluate(() => (window as unknown as Rig).__press(19));
  await expect.poll(() => page.evaluate(() => (window as unknown as Rig).__sent.length)).toBeGreaterThan(before);

  await page.evaluate(() => (window as unknown as Rig).__unplug());
  await expect(shown(page, /The display was disconnected\. The line above still shows the curve\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect a Braille display" })).toBeVisible();
  // The panel's own line: the touch copy prints its key in Braille too.
  await expect(page.locator("#braille-body [lang='en-Brai']")).toBeVisible();
});

test("a guided tour saved for offline plays its saved copy with the network off, then can be removed", async ({ page, context }) => {
  await answer(page, "**/api/tours", {
    voice: "Ruth",
    style: "calm",
    steps: [
      { text: "This is a cubic curve.", audioUrl: "/mock-audio/1.mp3" },
      { text: "Its highest turning point.", at: [-1, 2], audioUrl: "/mock-audio/2.mp3" },
    ],
  });
  await page.route("**/mock-audio/*.mp3", (r) => r.fulfill({ body: Buffer.alloc(2048), contentType: "audio/mpeg" }));
  await page.goto("/explore?preset=preset-cubic");
  await openTool(page, /^Guided tour/);
  await page.getByRole("button", { name: "Save this tour for offline" }).click();
  await expect(shown(page, /2 steps, .* It plays with no connection\./)).toBeVisible({ timeout: 15_000 });
  await context.setOffline(true);
  await page.getByRole("button", { name: "Play guided tour" }).click();
  await expect(shown(page, /Your saved copy, with no connection\./)).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
  await page.getByRole("button", { name: "Stop tour" }).click();
  await page.getByRole("button", { name: "Remove the offline copy" }).click();
  await page.getByRole("button", { name: "Yes, remove the copy" }).click();
  await expect(shown(page, /is gone from this device\. It still plays online\./)).toBeVisible();
});
