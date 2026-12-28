import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, type Route } from "@playwright/test";

/** Every page of the site, as a visitor reaches it. Backend pages degrade to an honest message locally. */
export const ROUTES = [
  "/",
  "/explore",
  "/explore?preset=preset-series-circuit",
  "/challenge",
  "/equation",
  "/photo",
  "/page-lesson",
  "/book",
  "/surface",
  "/learn",
  "/learn/g9-math-quadratic-graphs",
  "/learn/g9-physics-series-circuit",
  "/learn/class",
  "/homework",
  "/join",
  "/teacher",
  "/library",
  "/voice",
  "/impact",
  "/offline",
  "/privacy",
  "/help",
  "/accessibility",
  "/terms",
  "/embed?preset=preset-cubic",
  "/no-such-page",
] as const;

/** The pages that follow the learner's choice of dark or light: all but the player in another site's page. */
export const SITE_ROUTES = ROUTES.filter((path) => !path.startsWith("/embed"));
export const NIGHT = "rgb(7, 8, 12)";
export const PAPER = "rgb(252, 248, 239)";

/**
 * The windows every page must fit (PLAN 7c, Motion Guide "A physical and mobile review"): 320 is also
 * 400 percent zoom of 1280, and the last two are a phone on its side.
 */
export const SCREENS = [
  [300, 640],
  [320, 640],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
  [640, 320],
  [844, 390],
] as const;

/** Answer a backend route with JSON, as the deployed server would. */
export function answer(page: Page, url: string | RegExp, body: unknown, status = 200) {
  return page.route(url, (route: Route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }));
}

/** Text as a sighted learner sees it: the page's live regions repeat messages for screen readers, so skip those. */
export const shown = (page: Page, text: string | RegExp) => page.getByText(text).and(page.locator(":not(.sr-only)")).first();

/** Whether this build has the stand-in backend address, as CI gives it. Explore's scripts name it. */
export async function hasBackend(page: Page) {
  const get = async (path: string) => (await page.request.get(path)).text();
  const scripts = (await get("/explore")).match(/\/_next\/static\/chunks\/[\w.~-]+\.js/g);
  const texts = await Promise.all([...new Set(scripts)].map(get));
  return texts.some((text) => text.includes("/fake-backend"));
}

/**
 * Open one of the Lab's tools. The page is there before its scripts are awake, and a press before that is
 * lost. Start can be pressed as soon as they are.
 */
export async function openTool(page: Page, name: RegExp) {
  await expect(page.getByRole("button", { name: /^(Start|Stop) exploring$/ })).toBeEnabled();
  await page.getByRole("button", { name }).click();
}

/**
 * The page as it stands once it has opened: its scripts are awake and what fades in has done so. Home takes
 * a second and a half for it, and words that are half there have half their contrast.
 */
export async function opened(page: Page) {
  // The player in another site's page has no stage.
  if (new URL(page.url()).pathname !== "/embed") await page.locator("html[data-stage]").waitFor();
  await page.evaluate(async () => {
    const ending = document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime));
    await Promise.allSettled(ending.map((a) => a.finished));
  });
}

/** Serious or critical axe findings once the page has opened, as readable lines (empty when it passes). */
export async function axeProblems(page: Page): Promise<string[]> {
  await opened(page);
  const result = await new AxeBuilder({ page }).analyze();
  return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.impact} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

/** Whatever is wider than the window (WCAG 1.4.10), named. Things inside their own scroller are fine, and so is decoration that is cut off, as long as the page itself does not scroll sideways. */
export const tooWide = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const scrolls = (e: Element | null): boolean => !!e && e !== document.body && (/auto|scroll/.test(getComputedStyle(e).overflowX) || scrolls(e.parentElement));
    const out = [...document.querySelectorAll("body *:not(canvas):not(.sr-only)")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > w + 1 && !e.closest(".sr-only, [hidden], [aria-hidden=true]") && !scrolls(e.parentElement);
      })
      .slice(0, 3)
      .map((e) => `${e.tagName.toLowerCase()}.${String((e.className as unknown as { baseVal?: string }).baseVal ?? e.className)} ends at ${Math.round(e.getBoundingClientRect().right)} of ${w}`);
    if (!out.length && document.documentElement.scrollWidth > w) out.push(`the page scrolls sideways: ${document.documentElement.scrollWidth} of ${w}`);
    return out;
  });

/** What is still moving with nobody touching the page. */
export const moving = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => {
        const e = (a.effect as KeyframeEffect | null)?.target;
        return `${(a as CSSAnimation).animationName ?? "transition"} on ${e?.tagName.toLowerCase()}.${e?.getAttribute("class")}`;
      }),
  );

/** Collect uncaught page errors while a test runs. */
export function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

/**
 * A microphone the test drives by hand, in place of the browser's speech recognition. It stays off until
 * `live`, like a browser that is still asking for permission.
 */
export async function fakeMicrophone(page: Page) {
  await page.addInitScript(() => {
    type Heard = { results: { transcript: string }[][] };
    class Recognition {
      onaudiostart: (() => void) | null = null;
      onresult: ((e: Heard) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        (window as unknown as { mic: Recognition }).mic = this;
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.assign(window, { SpeechRecognition: Recognition, webkitSpeechRecognition: Recognition });
  });
  type Mic = { mic: { onaudiostart: () => void; onresult: (e: unknown) => void; onerror: (e: unknown) => void; onend: () => void } };
  return {
    live: () => page.evaluate(() => (window as unknown as Mic).mic.onaudiostart()),
    hears: (...guesses: string[]) => page.evaluate((g) => (window as unknown as Mic).mic.onresult({ results: [g.map((transcript) => ({ transcript }))] }), guesses),
    fails: (error: string) =>
      page.evaluate((code) => {
        const { mic } = window as unknown as Mic;
        mic.onerror({ error: code });
        mic.onend();
      }, error),
  };
}
