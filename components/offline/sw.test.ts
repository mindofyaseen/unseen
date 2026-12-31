import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { OFFLINE_CACHE } from "./device";
import { fakeCaches } from "./fakes";

const ORIGIN = "http://localhost";
const PAGES = [
  "/",
  "/explore",
  "/equation",
  "/surface",
  "/challenge",
  "/voice",
  "/learn",
  "/offline",
  "/privacy",
  "/help",
  "/v2/reader",
  "/v2/scratchpad",
  "/v2/cloud",
  "/v2/cloud/track",
  "/v2/tour-maker",
  "/v2/lights-out",
  "/start",
  "/demo",
  "/v2/desk",
  "/v2/cloud/studio",
];
const uses = (...files: string[]) =>
  files.map((f) => `<script src="/_next/static/${f}"></script>`).join("");
const loads = (...files: string[]) =>
  `Promise.all([${files.map((f) => `"static/${f}"`).join(",")}])`;

/** The offline worker with a site in place of the network and an empty device. */
function offlineWorker(site: Record<string, string>) {
  for (const path of PAGES) site[path] ??= uses("chunks/site.js");
  site["/_next/static/chunks/site.js"] ??= "";
  const on: Record<string, (event: object) => void> = {};
  const caches = fakeCaches();
  const net = { online: true };
  let turn: Promise<unknown> = Promise.resolve();
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, fn: (event: object) => void) =>
        (on[type] = fn),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
    caches,
    navigator: {
      locks: {
        request(_name: string, work: () => Promise<unknown>) {
          const mine = turn.then(work);
          turn = mine.catch(() => {});
          return mine;
        },
      },
    },
    fetch: async (request: string | { url: string }) => {
      const url = typeof request === "string" ? request : request.url;
      const { pathname } = new URL(url, ORIGIN);
      if (!net.online) throw new TypeError("Failed to fetch");
      return pathname in site
        ? new Response(site[pathname])
        : new Response("", { status: 404 });
    },
    // A browser reads a relative address from the worker's own.
    Response: class extends Response {
      static redirect(url: string) {
        return Response.redirect(new URL(url, ORIGIN));
      }
    },
    Headers,
    URL,
    Blob,
  });
  /** Fire an event, wait for all it promised and return its answer. */
  async function fire(type: string, event: object = {}) {
    const promised: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    on[type]!({
      ...event,
      waitUntil: (p: Promise<unknown>) => void promised.push(p),
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    const response = await answer;
    while (promised.length) await promised.shift();
    return response;
  }
  return {
    site,
    net,
    install: () => fire("install"),
    open: (url: string, destination = "document", method = "GET") =>
      fire("fetch", {
        request: { url: new URL(url, ORIGIN).href, destination, method },
      }),
    async save(...paths: unknown[]) {
      const heard: unknown[] = [];
      await fire("message", {
        data: { type: "save-pages", paths },
        ports: [{ postMessage: (m: object) => void heard.push({ ...m }) }],
      });
      return heard;
    },
    cache: () => caches.open(OFFLINE_CACHE),
    kept: async () => [...(await caches.open(OFFLINE_CACHE)).store.keys()],
  };
}

describe("the offline worker (public/sw.js)", () => {
  it("keeps the site's pages with every file they need, those loaded later included", async () => {
    const sw = offlineWorker({
      "/explore": uses("chunks/lab.js", "media/text.woff2"),
      "/_next/static/chunks/lab.js": loads("chunks/stage.js"),
      // Two scripts that load each other.
      "/_next/static/chunks/stage.js": loads("chunks/lab.js", "chunks/deep.js"),
      "/_next/static/chunks/deep.js": "",
      "/_next/static/media/text.woff2": "",
    });
    await sw.install();
    expect((await sw.kept()).sort()).toEqual(
      [
        ...PAGES,
        ...["deep", "lab", "site", "stage"].map(
          (f) => `/_next/static/chunks/${f}.js`,
        ),
        "/_next/static/media/text.woff2",
      ].sort(),
    );
    const copy = await (await sw.cache()).match("/explore");
    expect(copy!.headers.get("x-unseen-saved")).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(Number(copy!.headers.get("x-unseen-bytes"))).toBe(
      sw.site["/explore"]!.length,
    );
  });

  it("is not put in charge when one of the site's pages cannot be kept whole", async () => {
    const sw = offlineWorker({ "/surface": uses("chunks/gone.js") });
    await expect(sw.install()).rejects.toThrow("gone.js answered 404");
  });

  it("saves whole lessons only, says each one and leaves other pages alone", async () => {
    const sw = offlineWorker({
      "/learn/a": uses("chunks/site.js"),
      "/learn/b": uses("chunks/gone.js"),
      "/learn/c": uses("chunks/site.js"),
      "/teacher": uses("chunks/site.js"),
    });
    const heard = await sw.save(
      "/learn/a",
      "/learn/b",
      "/learn/c",
      "/teacher",
      7,
    );
    expect(heard).toEqual([
      { type: "saved", path: "/learn/a" },
      { type: "saved", path: "/learn/c" },
      { type: "done", full: false },
    ]);
    const kept = await sw.kept();
    expect(kept).toContain("/learn/a");
    expect(kept).not.toContain("/learn/b");
    expect(kept).not.toContain("/teacher");
  });

  it("stops when the device has no room left, and says so", async () => {
    const sw = offlineWorker({ "/learn/a": "a", "/learn/b": "b" });
    const cache = await sw.cache();
    const put = cache.put;
    cache.put = async (path, res) => {
      if (path === "/learn/b")
        throw new DOMException("no room", "QuotaExceededError");
      return put(path, res);
    };
    expect(await sw.save("/learn/a", "/learn/b", "/learn/a")).toEqual([
      { type: "saved", path: "/learn/a" },
      { type: "done", full: true },
    ]);
  });

  it("follows the site: a visit brings a kept page up to date and clears what no page needs", async () => {
    const sw = offlineWorker({
      "/explore": uses("chunks/old.js", "chunks/both.js"),
      "/learn/a": uses("chunks/both.js"),
      "/_next/static/chunks/old.js": "",
      "/_next/static/chunks/both.js": "",
      "/_next/static/chunks/new.js": "",
    });
    await sw.install();
    await sw.save("/learn/a");
    sw.site["/explore"] = uses("chunks/new.js");
    await sw.open("/explore?preset=p");
    const kept = await sw.kept();
    expect(kept).toContain("/_next/static/chunks/new.js");
    expect(kept).not.toContain("/_next/static/chunks/old.js");
    // The lesson still needs this one.
    expect(kept).toContain("/_next/static/chunks/both.js");
  });

  it("keeps the copy from before when the new page cannot be made whole", async () => {
    const sw = offlineWorker({ "/explore": uses("chunks/site.js") });
    await sw.install();
    sw.site["/explore"] = uses("chunks/gone.js");
    await sw.open("/explore");
    const copy = await (await sw.cache()).match("/explore");
    expect(await copy!.text()).toBe(uses("chunks/site.js"));
  });

  it("does not keep a page that nobody asked for, or bring back one that was removed", async () => {
    const sw = offlineWorker({ "/learn/a": "a", "/photo": "p" });
    await sw.install();
    await sw.open("/learn/a");
    await sw.open("/photo");
    const kept = await sw.kept();
    expect(kept).not.toContain("/learn/a");
    expect(kept).not.toContain("/photo");
  });

  it("with no connection opens the copy, and leads to Offline for a page that is not here", async () => {
    const sw = offlineWorker({ "/learn/a": "lesson a" });
    await sw.install();
    await sw.save("/learn/a");
    sw.net.online = false;
    expect(await (await sw.open("/learn/a?tour=t1"))!.text()).toBe("lesson a");
    const file = await sw.open("/_next/static/chunks/site.js", "script");
    expect(file!.ok).toBe(true);
    const away = await sw.open("/photo?from=desk");
    expect(away!.headers.get("location")).toBe(
      `${ORIGIN}/offline?wanted=%2Fphoto%3Ffrom%3Ddesk`,
    );
  });

  it("does not send Offline to itself when even that is gone", async () => {
    const sw = offlineWorker({});
    sw.net.online = false;
    expect((await sw.open("/offline?wanted=%2Fphoto"))!.type).toBe("error");
  });

  it("leaves the API, other sites, frames and anything sent alone", async () => {
    const sw = offlineWorker({});
    expect(await sw.open("/api/tours", "")).toBeUndefined();
    expect(await sw.open("/api/lti/login")).toBeUndefined();
    expect(await sw.open("https://s3.test/a.mp3", "audio")).toBeUndefined();
    expect(await sw.open("/embed", "iframe")).toBeUndefined();
    expect(await sw.open("/learn", "document", "POST")).toBeUndefined();
  });
});
