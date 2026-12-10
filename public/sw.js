/*
 * Unseen offline mode (ADR-038). Everything the engine does without AI keeps working with no
 * connection: Explore, Equation, Surfaces, the Blindfold Challenge, the curriculum and the Voice
 * settings. Pages are network first and fall back to the copy saved on the last visit; the
 * build's hashed static files are cache first; API calls are never cached, so nothing a student
 * or teacher sends is kept on the device by this worker.
 */
const VERSION = "unseen-offline-v1";
const PAGES = ["/", "/reference", "/reference/explore", "/reference/equation", "/reference/surface", "/reference/challenge", "/reference/voice", "/offline"];
const MAX_STATIC = 400;

async function savePage(cache, path) {
  const res = await fetch(path, { credentials: "same-origin" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put(path, res);
  // Save the scripts and styles the page needs, so it also runs offline.
  const assets = new Set(html.match(/\/_next\/static\/[\w.~%/-]+/g) || []);
  await Promise.all([...assets].map((a) => cache.add(a).catch(() => undefined)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => Promise.all(PAGES.map((p) => savePage(cache, p).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("unseen-offline-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith("/_next/static/"));
  for (const r of keys.slice(0, Math.max(0, keys.length - MAX_STATIC))) await cache.delete(r);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) {
          await cache.put(req, res.clone());
          void trim(cache);
        }
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(VERSION);
        try {
          const res = await fetch(req);
          if (res.ok && PAGES.includes(url.pathname)) await cache.put(url.pathname, res.clone());
          return res;
        } catch {
          return (await cache.match(url.pathname)) || (await cache.match("/offline")) || Response.error();
        }
      })(),
    );
  }
});
