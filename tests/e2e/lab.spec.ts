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

test("touch copy presets give a BRF key, a slicer file and layer snapped STL (F32)", async ({ page }) => {
  await page.goto("/reference/explore");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await page.getByLabel("My device").selectOption("text-11x11");
  await expect(page.getByLabel("Add grey print for sighted helpers")).not.toBeChecked();
  const [brf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download key for a text embosser (BRF)" }).click()]);
  expect(brf.suggestedFilename()).toMatch(/-key\.brf$/);
  const text = await (await brf.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("latin1"));
  expect(text).toContain("\r\n");
  expect(text).toMatch(/^[\x20-\x7e\r\n\f]+$/);
  await page.getByLabel("My 3D printer").selectOption("fdm-draft");
  const [ini] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download slicer settings" }).click()]);
  expect(ini.suggestedFilename()).toBe("unseen-fdm-draft.ini");
  const [stl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download 3D print (STL)" }).click()]);
  expect(stl.suggestedFilename()).toMatch(/-relief\.stl$/);
  await expect(page.getByText(/heights in whole 0\.2 mm layers/)).toBeVisible();
});

test("arrow keys before the lab starts say how to start (found by the persona simulator, F20)", async ({ page }) => {
  await page.goto("/reference/explore");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('[aria-live="assertive"]').first()).toHaveText(/Press the Start exploring button/);
});

test("Urdu voice commands: the microphone listens in Urdu and an Urdu phrase moves the lab (ADR-059)", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("unseen.voice", JSON.stringify({ speechLanguage: "ur", narrator: "system" }));
    localStorage.setItem("unseen.speechLanguage", "ur");
    const w = window as unknown as { __recLang?: string; webkitSpeechRecognition?: unknown; SpeechRecognition?: unknown };
    class FakeRecognition {
      lang = "";
      interimResults = false;
      maxAlternatives = 1;
      onresult: (e: unknown) => void = () => {};
      onend: () => void = () => {};
      onerror: (e: unknown) => void = () => {};
      start() {
        w.__recLang = this.lang;
        setTimeout(() => {
          this.onresult({ results: [[{ transcript: "اگلا نقطہ" }]] });
          this.onend();
        }, 50);
      }
      stop() {}
    }
    w.SpeechRecognition = FakeRecognition;
    w.webkitSpeechRecognition = FakeRecognition;
  });
  await page.goto("/reference/explore");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await page.getByRole("button", { name: "Speak a command" }).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __recLang?: string }).__recLang)).toBe("ur-PK");
  await expect.poll(() => page.locator('[aria-live][lang="ur"]').allTextContents().then((t) => t.join(" "))).toMatch(/[\u0600-\u06FF]/);
});

test("a guided tour saved for offline plays its saved copy with no connection (F26)", async ({ page, context }) => {
  await page.route("**/api/tours", (route) =>
    route.fulfill({
      json: {
        voice: "Ruth",
        style: "calm",
        steps: [
          { text: "This is a parabola.", audioUrl: "/mock-audio/1.mp3" },
          { text: "Its lowest point.", at: [2, -1], audioUrl: "/mock-audio/2.mp3" },
        ],
      },
    }),
  );
  await page.route("**/mock-audio/*.mp3", (route) => route.fulfill({ body: Buffer.alloc(2048), contentType: "audio/mpeg" }));
  await page.addInitScript(() => localStorage.setItem("unseen.voice", JSON.stringify({ narrator: "natural" })));
  await page.goto("/reference/explore");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await page.getByRole("button", { name: "Save this tour for offline" }).click();
  await expect(page.getByText(/Saved for offline listening: 2 steps/)).toBeVisible({ timeout: 15_000 });
  await context.setOffline(true);
  await page.getByRole("button", { name: "Play guided tour" }).click();
  await expect(page.getByText("Playing your saved copy of this tour, narrated by Ruth.")).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
  await page.getByRole("button", { name: "Stop tour" }).click();
  await page.getByRole("button", { name: "Remove the offline copy" }).click();
  await expect(page.getByText("The saved copy of this tour is removed.")).toBeVisible();
});

test("voice control replies in Urdu: a voice change is confirmed in Urdu script (ADR-062)", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("unseen.voice", JSON.stringify({ speechLanguage: "ur", narrator: "system" }));
    localStorage.setItem("unseen.speechLanguage", "ur");
    const w = window as unknown as { webkitSpeechRecognition?: unknown; SpeechRecognition?: unknown };
    class FakeRecognition {
      lang = "";
      interimResults = false;
      maxAlternatives = 1;
      onresult: (e: unknown) => void = () => {};
      onend: () => void = () => {};
      onerror: (e: unknown) => void = () => {};
      start() {
        setTimeout(() => {
          this.onresult({ results: [[{ transcript: "مردانہ آواز" }]] });
          this.onend();
        }, 50);
      }
      stop() {}
    }
    w.SpeechRecognition = FakeRecognition;
    w.webkitSpeechRecognition = FakeRecognition;
  });
  await page.goto("/reference/explore");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await page.getByRole("button", { name: "Speak a command" }).first().click();
  await expect.poll(() => page.locator('[aria-live][lang="ur"]').allTextContents().then((t) => t.join(" "))).toContain("مردانہ آواز لگا رہے ہیں۔");
});
