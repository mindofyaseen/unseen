import { expect, test, type Page } from "@playwright/test";
import { answer, axeProblems, fakeMicrophone, shown, tooWide } from "./helpers";

const strip = (page: Page) => page.getByRole("region", { name: "Speak to Unseen" });
const field = (page: Page) => page.getByLabel("Type a command or a question");

async function askByTyping(page: Page, words: string) {
  if (!(await field(page).isVisible())) {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Ask by typing" }).click();
  }
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(words);
  await page.keyboard.press("Enter");
}

test("typed: a command moves the point here, and says who answered; focus stays in the field", async ({ page }) => {
  await page.goto("/explore?preset=preset-cubic");
  await askByTyping(page, "next point");
  await expect(strip(page)).toContainText(/Command\s*Next key point/);
  await expect(page.locator("main [class*=reading]").first()).toContainText("Crossing");
  await expect(field(page)).toBeFocused();
  expect(await axeProblems(page)).toEqual([]);

  // A question goes to this diagram's tutor, which can work out a crossing with no server.
  await askByTyping(page, "what are the roots");
  await expect(strip(page)).toContainText(/Tutor\s*Asked about this diagram/);
  await expect(page.getByRole("list", { name: "Conversation" })).toContainText("Calculated from the diagram");
});

test("hold V to talk: live only when the microphone is on, words as they are heard, let go to finish", async ({ page }) => {
  const mic = await fakeMicrophone(page);
  await page.goto("/privacy");
  await page.keyboard.down("v");
  await expect(strip(page)).toContainText("Asking to use the microphone");
  await expect(page.locator("#speak")).not.toHaveAttribute("data-live");
  await mic.live();
  await expect(page.locator("#speak")).toHaveAttribute("data-live", "true");
  await mic.hears("open lear");
  await expect(strip(page)).toContainText("open lear");
  await mic.hears("open learned", "open learn");
  await page.waitForTimeout(450);
  await page.keyboard.up("v");
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(shown(page, "Opening Lessons.")).toBeVisible();
});

test("a blocked microphone says so and leaves typing ready; Escape puts the strip away", async ({ page }) => {
  const mic = await fakeMicrophone(page);
  await page.goto("/learn");
  await page.getByRole("button", { name: "Ask by voice", exact: true }).click();
  await mic.fails("not-allowed");
  await expect(shown(page, /The microphone is blocked for this site/)).toBeVisible();
  await field(page).focus();
  await page.keyboard.press("Escape");
  await expect(strip(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Ask by voice", exact: true })).toBeFocused();
});

test("Escape stops listening first, and only then exploring", async ({ page }) => {
  const mic = await fakeMicrophone(page);
  await page.goto("/explore?preset=preset-cubic");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await expect(page.getByRole("application")).toBeFocused();
  await page.keyboard.press("v");
  await mic.live();
  await page.keyboard.press("Escape");
  await expect(strip(page)).toBeHidden();
  await expect(page.getByRole("application")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start exploring" })).toBeFocused();
});

test("an answer in Urdu is marked as Urdu and reads from the right", async ({ page }) => {
  await answer(page, "**/api/assistant", { say: "سب سے نچلا نقطہ", via: "model", action: null });
  await page.goto("/library");
  await askByTyping(page, "tell the class a short story about graphs");
  const said = strip(page).locator("[lang=ur]");
  await expect(said).toHaveText("سب سے نچلا نقطہ");
  await expect(said).toHaveCSS("direction", "rtl");
  await expect(strip(page)).toContainText("Assistant");
});

test("Access: each choice works at once and is still there after a reload", async ({ page }) => {
  await fakeMicrophone(page);
  await page.goto("/learn");
  const access = page.getByRole("button", { name: "Settings", exact: true });
  await access.click();
  await expect(page.getByRole("button", { name: "Ask by typing" })).toBeFocused();
  expect(await axeProblems(page)).toEqual([]);
  await page.getByLabel("Spoken language").selectOption("ur");
  await page.getByRole("switch", { name: /Motion/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  await expect(page.locator("html")).toHaveAttribute("data-stage", "still");
  await page.getByRole("switch", { name: /Single-key shortcuts/ }).click();

  await page.getByRole("button", { name: "Keyboard help" }).click();
  await expect(page.getByRole("dialog")).toContainText("Keys on this page");
  await expect(page.getByRole("dialog")).not.toContainText("hold it while you talk");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Keyboard help" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(access).toBeFocused();

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  await page.keyboard.press("v");
  await page.waitForTimeout(300);
  await expect(strip(page)).toBeHidden();
  await access.click();
  await expect(page.getByLabel("Spoken language")).toHaveValue("ur");
  await expect(page.getByRole("switch", { name: /Motion/ })).toHaveAttribute("aria-checked", "false");
});

test("on a phone Access is part of the Menu, and the strip fits", async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 640 });
  await page.goto("/explore?preset=preset-cubic");
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(await tooWide(page)).toEqual([]);
  await page.getByRole("button", { name: "Ask by typing" }).click();
  await expect(field(page)).toBeFocused();
  expect(await tooWide(page)).toEqual([]);
});

test("with Speak aloud on, a page says its name and what it is for on arrival; a key silences it", async ({ page }) => {
  await page.addInitScript(() => {
    const said: string[] = [];
    Object.assign(window, { said, silenced: 0 });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak: (u: { text: string }) => void said.push(u.text),
        cancel: () => void (window as unknown as { silenced: number }).silenced++,
        getVoices: () => [],
        resume: () => {},
        pause: () => {},
      },
    });
    localStorage.setItem("unseen.voice", JSON.stringify({ selfVoicing: true, narrator: "system" }));
  });
  await page.goto("/privacy");
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said.join(" "));
  await expect.poll(said).toContain("Privacy. What happens to your work");
  const before = await page.evaluate(() => (window as unknown as { silenced: number }).silenced);
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => (window as unknown as { silenced: number }).silenced)).toBeGreaterThan(before);
});

test("Voice settings leads back to the diagram it was opened from, with the point where it was", async ({ page }) => {
  await page.goto("/explore?preset=preset-cubic");
  await page.getByRole("button", { name: "Start exploring" }).click();
  await page.keyboard.press("l");
  await page.keyboard.press("Escape");
  const reading = page.locator("main [class*=reading]").first();
  const point = await reading.innerText();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.locator("#site-menu").getByRole("link", { name: "Voice settings" }).click();
  await expect(page).toHaveURL(/\/voice$/);
  await page.getByRole("link", { name: "Back to Hear a graph" }).click();
  await expect(page).toHaveURL(/\/explore\?preset=preset-cubic$/);
  await expect(reading).toHaveText(point.replace(/\n/g, ""));
  await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeFocused();
});
