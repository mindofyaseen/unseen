/*
 * Unseen offline mode (ADR-038). Everything the engine does without AI keeps working with no
 * connection: Explore, Equation, Surfaces, the Blindfold Challenge, the curriculum and the Voice
 * settings. Pages are network first and fall back to the copy saved on the last visit; the
 * build's hashed static files are cache first; API calls are never cached, so nothing a student
 * or teacher sends is kept on the device by this worker.
 */
const VERSION = "unseen-offline-v1"; // Also in components/offline/levelOffline.ts.
const PAGES = ["/", "/reference", "/reference/explore", "/reference/equation", "/reference/surface", "/reference/challenge", "/reference/voice", "/offline"];
const MAX_STATIC = 400;

/** Save a page and the scripts and styles it needs. Returns the bytes newly stored. */
async function savePage(cache, path) {
  const res = await fetch(path, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  const html = await res.clone().text();
  await cache.put(path, res);
  let bytes = html.length;
  const assets = new Set(html.match(/\/_next\/static\/[\w.~%/-]+/g) || []);
  await Promise.all(
    [...assets].map(async (a) => {
      if (await cache.match(a)) return;
      const r = await fetch(a).catch(() => null);
      if (!r || !r.ok) return;
      const blob = await r.clone().blob();
      bytes += blob.size;
      await cache.put(a, r);
    }),
  );
  return bytes;
}

/**
 * A whole curriculum level saved for offline (F26, ADR-064): the page asks through a MessageChannel
 * with the lesson paths, and hears back after each one. Only /learn pages can be saved this way.
 */
self.addEventListener("message", (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];
  const paths = Array.isArray(data.paths) ? data.paths.filter((p) => typeof p === "string" && /^\/learn(\/[a-z0-9-]+)?$/.test(p)).slice(0, 80) : [];
  if (data.type === "save-pages") {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(VERSION);
        let bytes = 0;
        let saved = 0;
        for (const p of paths) {
          try {
            bytes += await savePage(cache, p);
            saved++;
          } catch {
            // One failed lesson does not stop the others; the count says how many were saved.
          }
          if (port) port.postMessage({ type: "progress", saved, total: paths.length });
        }
        if (port) port.postMessage({ type: "done", saved, total: paths.length, bytes });
      })(),
    );
  } else if (data.type === "remove-pages") {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(VERSION);
        // The shared /learn index stays: other levels may need it.
        for (const p of paths) if (p !== "/learn") await cache.delete(p);
        if (port) port.postMessage({ type: "removed", total: paths.length });
      })(),
    );
  }
});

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
          // Keep the built-in pages and every page saved for offline up to date.
          if (res.ok && (PAGES.includes(url.pathname) || (await cache.match(url.pathname)))) await cache.put(url.pathname, res.clone());
          return res;
        } catch {
          return (await cache.match(url.pathname)) || (await cache.match("/offline")) || Response.error();
        }
      })(),
    );
  }
});
