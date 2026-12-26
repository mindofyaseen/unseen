import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * A teacher's page on another site, with the player between two links of its own. It has a server of its
 * own: a browser does not load `localhost` into a page that came from no real address.
 */
async function hostPage(page: Page, src: string) {
  const site = createServer((_, res) =>
    res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html lang="en"><title>Year 10</title><body style="margin:0;padding:24px;font:16px sans-serif">
        <h1>Homework help</h1><p style="height:900px">Read this first.</p>
        <a id="before" href="#before">Before the player</a>
        <iframe id="player" src="${src}" title="Hear this diagram: Cubic" width="100%" height="640" style="border:0" allow="autoplay"></iframe>
        <a id="after" href="#after">After the player</a><p style="height:900px">More to read.</p></body></html>`),
  );
  await new Promise<void>((ready) => site.listen(0, "127.0.0.1", ready));
  page.once("close", () => {
    site.close();
    site.closeAllConnections();
  });
  await page.goto(`http://127.0.0.1:${(site.address() as AddressInfo).port}/lesson`);
}
const focused = (page: Page) => page.evaluate(() => document.activeElement?.id);
/** Press Tab and say where the focus is once it has crossed from one site's process to the other's. */
async function tab(page: Page) {
  await page.keyboard.press("Tab");
  await page.waitForTimeout(60);
  return focused(page);
}
/** The scripts that bring three.js, found as a browser finds them: each script names those it loads later. */
async function stageFiles(request: APIRequestContext): Promise<string[]> {
  const read = async (path: string) => (await request.get(path)).text();
  const brings3d = new Map<string, boolean>();
  let texts = [await read("/")];
  while (texts.length) {
    const named = texts.flatMap((text) => text.match(/static\/chunks\/[\w.~-]+\.js/g) ?? []);
    texts = await Promise.all(
      [...new Set(named)]
        .filter((name) => !brings3d.has(name))
        .map(async (name) => {
          const text = await read(`/_next/${name}`);
          brings3d.set(name, text.includes("WebGLRenderer"));
          return text;
        }),
    );
  }
  return [...brings3d.keys()].filter((name) => brings3d.get(name));
}

test("the embed carries no site chrome, calls no API, and gives the keys back when stopped", async ({ page }) => {
  const api: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) api.push(r.url());
  });
  await page.goto("/embed?preset=preset-cubic");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Cubic/);
  await expect(page.locator(".site-header")).toHaveCount(0);
  await expect(page.locator(".stage-canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "Start exploring" }).click();
  await expect(page.getByRole("application")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start exploring" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("application")).toHaveCount(0);
  expect(api).toEqual([]);
});

test("inside another site: Tab goes in, through and out, and starting never scrolls the host", async ({ page, baseURL }) => {
  await hostPage(page, `${baseURL}/embed?preset=preset-cubic`);
  const player = page.frameLocator("#player");
  await expect(player.getByRole("heading", { level: 1 })).toHaveText(/Cubic/);
  await page.locator("#before").focus();
  expect(await tab(page)).toBe("player");

  await player.getByRole("button", { name: "Start exploring" }).focus();
  const y = await page.evaluate(() => scrollY);
  await page.keyboard.press("Enter");
  await expect(player.getByRole("application")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await page.keyboard.press("Escape");
  await expect(player.getByRole("button", { name: "Start exploring" })).toBeFocused();

  // Every control in the frame is passed once, then the host's own next link has the focus.
  let at = await tab(page);
  for (let steps = 1; at === "player" && steps < 60; steps++) at = await tab(page);
  expect(at).toBe("after");
});

test("only the player may be framed by another site", async ({ request }) => {
  const policy = async (path: string) => (await request.get(path)).headers()["content-security-policy"];
  expect(await policy("/embed?preset=preset-cubic")).toContain("frame-ancestors *");
  for (const path of ["/", "/explore", "/teacher", "/learn/class"]) expect(await policy(path)).toContain("frame-ancestors 'none'");
});

test("the point goes with the sound of the whole curve, and Stop really stops it", async ({ page }) => {
  await page.goto("/embed?preset=preset-cubic");
  const reading = page.locator("main [class*=reading] p").first();
  const rest = await reading.innerText();
  await page.getByRole("button", { name: "Play the whole curve" }).click();
  await expect.poll(() => reading.innerText()).not.toBe(rest);
  await page.getByRole("button", { name: "Stop the curve" }).click();
  await expect(page.getByRole("button", { name: "Play the whole curve" })).toBeVisible();
  await expect.poll(() => reading.innerText()).toBe(rest);
});

test("the full version of a shared diagram opens the same diagram, and no link can claim a teacher's check", async ({ page }) => {
  const presets = (await (await page.request.get("/api/diagrams/presets")).json()) as { categories: { docs: { id: string; meta: { title: string } }[] }[] };
  const doc = presets.categories.flatMap((c) => c.docs).find((d) => d.id === "preset-cubic")!;
  doc.meta.title = "A shared curve";
  const text = Buffer.from(JSON.stringify(doc)).toString("base64url");
  await page.goto(`/embed#doc=${text}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A shared curve");
  const full = await page.getByRole("link", { name: /Open full version/ }).getAttribute("href");
  await page.goto(full!);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A shared curve");
  await expect(page.locator("main").getByText("Teacher checked")).toHaveCount(0);

  await page.goto("/embed?preset=preset-gone");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("This example is not available here any more.");
  await page.goto("/embed#doc=broken!");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("damaged");
});

test.describe("on a bad connection", () => {
  // The offline worker would fetch the file past the test.
  test.use({ serviceWorkers: "block" });

  test("when the stage's file cannot be fetched, the still figures stand in", async ({ page, request }) => {
    const files = await stageFiles(request);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) await page.route(`**/${file}`, (r) => r.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-stage", "still");
    await expect(page.locator(".chapter-still").first()).toBeVisible();
  });
});

test("a lost graphics context leaves the page working, and the stage is built again when it returns", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-stage", /live|still/, { timeout: 15000 });
  test.skip((await page.locator("html").getAttribute("data-stage")) !== "live", "no WebGL here");
  const lose = (restore: boolean) =>
    page.evaluate((back) => {
      const w = window as unknown as { __lose?: WEBGL_lose_context | null };
      const gl = document.querySelector<HTMLCanvasElement>(".stage-canvas")!.getContext("webgl2");
      w.__lose ??= gl!.getExtension("WEBGL_lose_context");
      if (back) w.__lose!.restoreContext();
      else w.__lose!.loseContext();
    }, restore);
  await lose(false);
  await expect(page.locator("html")).toHaveAttribute("data-stage", "still");
  await expect(page.getByRole("button", { name: "Hear this graph" })).toBeEnabled();
  await lose(true);
  await expect(page.locator("html")).toHaveAttribute("data-stage", "live", { timeout: 15000 });
});

test("a phone browser from before 2023 opens the film at its beginning", async ({ page }) => {
  // Chrome 103 on a visitor's phone knew neither svh, dvh and lvh nor :has(). A browser leaves out what it does
  // not know, so the same parts are spoiled on their way here.
  await page.route(/\.css(\?|$)/, async (route) => {
    const response = await route.fetch();
    const css = (await response.text()).replace(/(\d)([sdl]vh)\b/g, "$1no$2").replaceAll(":has(", ":no-has(");
    await route.fulfill({ response, body: css });
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect(page.locator("html")).toHaveAttribute("data-film", "in");
  const place = (id: string) => page.evaluate((id) => document.getElementById(id)!.getBoundingClientRect().top / innerHeight, id);
  expect(await place("make")).toBeGreaterThan(4);
  expect(await place("directory")).toBeGreaterThan(8);
});

test.describe("before any script runs", () => {
  test.use({ javaScriptEnabled: false });

  test("a chapter has its place, so a link to it, Back and a reload are the browser's own work", async ({ page }) => {
    for (const [chapter, moment] of [["explore", 0.34], ["make", 0.565], ["teach", 0.948]] as const) {
      await page.goto("/privacy");
      await page.goto(`/#${chapter}`);
      // The film's progress at this scroll position, counted as FilmProgress counts it.
      const at = await page.evaluate(() => {
        const film = document.getElementById("film")!;
        const top = scrollY + film.getBoundingClientRect().top;
        const start = top + film.querySelector("section")!.offsetHeight;
        const coda = film.querySelector<HTMLElement>("[data-coda]")!.offsetHeight;
        const end = top + film.offsetHeight - innerHeight - coda;
        return 0.06 + (0.94 * (scrollY - start)) / (end - start);
      });
      expect(at, chapter).toBeCloseTo(moment, 2);
    }
  });
});

test("a link to a chapter opens the film there, and a reload stays where you were", async ({ page }) => {
  const chapter = page.locator("[data-film-rail] [aria-current]");
  await page.goto("/#teach");
  await expect(chapter).toHaveAttribute("data-chapter-link", "teach");
  await page.goto("/#make");
  await expect(chapter).toHaveAttribute("data-chapter-link", "make");
  await expect(page.locator("html")).toHaveAttribute("data-world", "paper");
  await page.evaluate(() => scrollBy({ top: -0.2 * document.documentElement.scrollHeight, behavior: "instant" }));
  await expect(chapter).toHaveAttribute("data-chapter-link", "explore");
  const there = await page.evaluate(() => Math.round(scrollY));
  await page.reload();
  await expect(chapter).toHaveAttribute("data-chapter-link", "explore");
  expect(Math.abs((await page.evaluate(() => Math.round(scrollY))) - there)).toBeLessThan(60);
});
