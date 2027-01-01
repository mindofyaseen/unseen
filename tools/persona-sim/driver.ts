import type { Page } from "@playwright/test";
import type { Observation, SimAction, SimPage } from "./agent";

/**
 * The Playwright side of the simulator (F20): the page as a screen reader exposes it. The model
 * sees Playwright's ARIA snapshot (roles, names, states) and the live region text, never pixels,
 * and acts with keys, named controls and labelled fields only.
 */

/** Collect every live region and status announcement into window.__heard (installed before any page script). */
export const HEARD_SCRIPT = `(() => {
  const heard = (window.__heard = []);
  const live = (el) => el instanceof Element && (el.closest('[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"],[role="log"]'));
  new MutationObserver((records) => {
    const seen = new Set();
    for (const r of records) {
      const region = live(r.target instanceof Element ? r.target : r.target.parentElement);
      if (!region || seen.has(region)) continue;
      seen.add(region);
      const text = (region.textContent || "").replace(/\\s+/g, " ").trim();
      if (text) heard.push(text);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true });
})();`;

export function playwrightSimPage(page: Page): SimPage {
  let lastFocus = "";
  return {
    async observe(): Promise<Observation> {
      await page.waitForLoadState("domcontentloaded");
      // Give announcements a moment to land, as a listener would.
      await page.waitForTimeout(700);
      const take = () =>
        page.evaluate(() => {
          const w = window as unknown as { __heard?: string[] };
          return w.__heard ? w.__heard.splice(0) : [];
        });
      // A link or a filter may navigate while we listen: wait for the new page and listen again.
      const heard = await take().catch(async () => {
        await page.waitForLoadState("domcontentloaded");
        await page.waitForTimeout(700);
        return take().catch(() => [] as string[]);
      });
      // A screen reader reads the control that gets focus, so a focus change is heard too.
      const focus = await page
        .locator(":focus")
        .first()
        .ariaSnapshot({ timeout: 1000 })
        .then((t) => t.replace(/^- /, "").split(String.fromCharCode(10))[0]!.trim())
        .catch(() => "");
      // A screen reader also reads the field's description (aria-describedby) after its name.
      const described = await page
        .evaluate(() => {
          const ids = document.activeElement?.getAttribute("aria-describedby")?.split(/\s+/) ?? [];
          return ids.map((id) => document.getElementById(id)?.textContent?.trim() ?? "").filter(Boolean).join(" ");
        })
        .catch(() => "");
      if (focus && focus !== lastFocus) heard.push(`Focus: ${focus}${described ? `. ${described}` : ""}`);
      lastFocus = focus;
      const tree = await page.locator("body").ariaSnapshot({ timeout: 5000 }).catch(() => "(the page could not be read)");
      return { url: page.url(), title: await page.title(), tree, heard };
    },
    async act(action: Exclude<SimAction, { kind: "done" | "giveUp" }>): Promise<void> {
      if (action.kind === "press") await page.keyboard.press(action.key);
      else if (action.kind === "activate") {
        const target = page.getByRole(action.role, { name: action.name }).first();
        if (action.role === "checkbox" || action.role === "radio") await target.check({ timeout: 3000 });
        else await target.click({ timeout: 3000 });
      } else {
        // A screen reader user picks the field whose label is exactly the one named: "To" must not land on
        // "Story" or "Idea to explain", which a partial match finds first.
        const exact = page.getByLabel(action.label, { exact: true });
        const field = ((await exact.count()) > 0 ? exact : page.getByLabel(action.label)).first();
        if (action.kind === "fill") await field.fill(action.text, { timeout: 3000 });
        else await field.selectOption({ label: action.option }, { timeout: 3000 });
      }
    },
  };
}
