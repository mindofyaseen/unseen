import { expect, test } from "@playwright/test";

/**
 * Core Web Vitals on a production build (PLAN 8, "Measure before submission"): Largest Contentful Paint,
 * Cumulative Layout Shift and the slowest interaction, on this computer and slowed to a mid-range phone
 * on a slow connection (the numbers Lighthouse uses). Opt-in with PERF=1 on real hardware: a CI runner
 * draws WebGL in software, which is not a fair machine. A slowed computer is an estimate, not a phone.
 */
test.skip(!process.env.PERF, "set PERF=1 to measure");

const PAGES = ["/", "/explore", "/learn", "/learn/g9-math-quadratic-graphs", "/equation"];
const PROFILES = {
  computer: { width: 1440, height: 900, slower: 1, network: null },
  phone: { width: 390, height: 844, slower: 4, network: { offline: false, latency: 150, downloadThroughput: 204_800, uploadThroughput: 96_000 } },
} as const;
interface Vitals {
  lcp: number;
  what: string;
  cls: number;
  moved: string[];
  inp: number;
}

for (const [name, p] of Object.entries(PROFILES))
  for (const path of PAGES)
    test(`${name} ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: p.width, height: p.height });
      const cdp = await page.context().newCDPSession(page);
      if (p.network) await cdp.send("Network.emulateNetworkConditions", p.network);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.slower });
      await page.addInitScript(() => {
        const v = { lcp: 0, what: "", cls: 0, moved: [] as string[], inp: 0 };
        Object.assign(window, { vitals: v });
        const watch = (type: string, each: (e: PerformanceEntry) => void, more = {}) =>
          new PerformanceObserver((l) => l.getEntries().forEach(each)).observe({ type, buffered: true, ...more });
        const name = (e: Element | null | undefined) => (e ? `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}` : "?");
        watch("largest-contentful-paint", (e) => {
          v.lcp = e.startTime;
          v.what = name((e as PerformanceEntry & { element?: Element }).element);
        });
        watch("layout-shift", (e) => {
          const s = e as PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Element }[] };
          if (s.hadRecentInput) return;
          v.cls += s.value;
          v.moved.push(...(s.sources ?? []).slice(0, 2).map((x) => name(x.node)));
        });
        watch("event", (e) => (e as PerformanceEntry & { interactionId?: number }).interactionId && (v.inp = Math.max(v.inp, e.duration)), { durationThreshold: 16 });
      });
      await page.goto(path, { waitUntil: "load" });
      await page.waitForTimeout(1500);
      // Two real interactions: opening and closing the Menu.
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.waitForTimeout(600);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      const v = await page.evaluate(() => (window as unknown as { vitals: Vitals }).vitals);
      console.log(`${name} ${path}: LCP ${Math.round(v.lcp)} ms (${v.what}), CLS ${v.cls.toFixed(3)} ${[...new Set(v.moved)].slice(0, 3).join(" ")}, INP ${Math.round(v.inp)} ms`);
      expect.soft(v.lcp).toBeLessThan(2500);
      expect.soft(v.cls).toBeLessThan(0.1);
      expect.soft(v.inp).toBeLessThan(200);
    });
