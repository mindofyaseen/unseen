import { expect, test } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

test.use({ viewport: { width: 1440, height: 900 } });

const serious = (v: { impact?: string | null }) => v.impact === "serious" || v.impact === "critical";

test("Explore shows the relief plate behind a keyboard lab and stays accessible", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/reference/explore");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await expect(page.getByRole("application").first()).toBeFocused();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
  await expect(page.locator(".stage-canvas")).toHaveAttribute("aria-hidden", "true", { timeout: 15_000 });
  await expect(page.locator(".diagram-stage .stage-view")).toHaveAttribute("aria-hidden", "true");
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter(serious).map((v) => `${v.impact} ${v.id}`)).toEqual([]);
  expect(errors).toEqual([]);
});

test("the blindfold is truly black, and the reveal shows the plate afterwards", async ({ page }) => {
  await page.goto("/reference/challenge");
  await page.getByRole("button", { name: "Start blindfolded" }).click();
  await expect(page.getByRole("application").first()).toBeVisible();
  // Nothing on the stage can reveal the answer while playing.
  await expect(page.locator(".diagram-stage")).toHaveCount(0);
  await expect(page.locator(".stage-view")).toHaveCount(0);
  // Keys are ignored during the spoken countdown, so keep trying to lock until "go" has passed.
  await expect(async () => {
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: /Your result/ })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.locator(".diagram-stage .stage-view")).toHaveAttribute("aria-hidden", "true");
});

test("a Braille display connected over WebHID shows the curve and moves with its router keys (F28)", async ({ page }) => {
  await page.addInitScript(() => {
    const P = 0x41 << 16;
    const w = window as unknown as { __sent: number[][]; __press: (cell: number) => void };
    w.__sent = [];
    let listener: ((e: { reportId: number; data: DataView }) => void) | null = null;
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
      addEventListener: (_t: string, fn: typeof listener) => void (listener = fn),
      removeEventListener: () => void (listener = null),
    };
    Object.defineProperty(navigator, "hid", { value: { requestDevice: async () => [device] } });
    w.__press = (cell: number) => {
      const bytes = new Uint8Array(3);
      bytes[cell >> 3] = (bytes[cell >> 3] ?? 0) | (1 << (cell & 7));
      listener?.({ reportId: 1, data: new DataView(bytes.buffer) });
    };
  });
  await page.goto("/reference/explore");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await page.getByRole("button", { name: "Connect a Braille display directly" }).click();
  await expect(page.getByText("Test Display 20 connected with 20 cells.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __sent: number[][] }).__sent.length)).toBeGreaterThan(0);
  const first = await page.evaluate(() => (window as unknown as { __sent: number[][] }).__sent.at(-1)!);
  expect(first).toHaveLength(20);
  expect(first.some((b) => b !== 0)).toBe(true);
  // The full column (0x47 or 0xb8 or 0xff) marks the cursor; a router press on the last cell moves it there.
  await page.evaluate(() => (window as unknown as { __press: (c: number) => void }).__press(19));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __sent: number[][] }).__sent.at(-1)![19])).toBeGreaterThanOrEqual(0x47);
  await page.getByRole("button", { name: "Disconnect Test Display 20" }).click();
  await expect(page.getByText("The display is disconnected.")).toBeVisible();
});
