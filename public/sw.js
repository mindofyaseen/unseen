/*
 * Unseen offline mode (ADR-038). Everything the engine does without AI keeps working with no connection:
 * Explore, Equation, 3D surfaces, Find by sound, the curriculum and the Voice settings. A page is kept only
 * together with every file it needs, so a page that is kept always opens. Pages come from the network first
 * and from their copy without one. A kept file of the build is used at once, because it never changes. API
 * calls are never kept, so nothing a student or teacher sends stays on the device through this worker.
 */
const CACHE = "unseen-offline-v1"; // Also in components/offline/device.ts.
/** Kept on every device from the first visit. Also in components/offline/inventory.ts. */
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
/** Kept when asked for, besides those: the lessons. */
const LESSON = /^\/learn\/[a-z0-9-]+$/;

/** One job at a time on the copies, so that clearing up never meets a page that is still arriving. */
const job = (work) =>
  navigator.locks.request(CACHE, async () => work(await caches.open(CACHE)));

/**
 * Every file of the build that a page needs: the ones it names, and the ones its scripts load later (the 3D
 * stage, the curriculum search). `read` gives a file's text. Files in `known` are not read again. The fonts
 * for other alphabets are left out: they weigh 600 kilobytes, and without them the device's own font shows
 * those letters.
 */
async function filesOf(page, read, known = new Set()) {
  const files = new Set(known);
  let texts = [page];
  while (texts.length) {
    const names = texts.flatMap(
      (text) => text.match(/static\/(?:chunks|media)\/[\w.~-]+/g) ?? [],
    );
    const next = [...new Set(names.map((name) => `/_next/${name}`))].filter(
      (file) => !files.has(file),
    );
    for (const file of next) files.add(file);
    texts = await Promise.all(next.map(read));
  }
  return files;
}

/** Keep a page once every file it needs is here. Returns those files, for the next page in the same job. */
async function keep(cache, path, answer, known) {
  if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
  const page = await answer.text();
  const fetchOnce = async (file) => {
    const copy = await cache.match(file);
    if (copy) return copy.text();
    const res = await fetch(file);
    if (!res.ok) throw new Error(`${file} answered ${res.status}`);
    await cache.put(file, res.clone());
    return res.text();
  };
  const files = await filesOf(page, fetchOnce, known);
  const headers = new Headers(answer.headers);
  headers.set("x-unseen-saved", new Date().toISOString());
  headers.set("x-unseen-bytes", String(new Blob([page]).size));
  await cache.put(path, new Response(page, { headers }));
  return files;
}

/** Delete the files that no kept page needs any more: those of an earlier build. */
async function tidy(cache) {
  const paths = (await cache.keys()).map(
    (request) => new URL(request.url).pathname,
  );
  const isFile = (path) => path.startsWith("/_next/");
  const read = async (path) => (await cache.match(path))?.text() ?? "";
  let needed = new Set();
  for (const page of paths.filter((path) => !isFile(path)))
    needed = await filesOf(await read(page), read, needed);
  for (const path of paths)
    if (isFile(path) && !needed.has(path)) await cache.delete(path);
}

/** A page that is kept follows the site: a visit brings its copy up to date. */
const renew = (path, answer) =>
  job(async (cache) => {
    const copy = await cache.match(path);
    if (
      copy
        ? (await copy.text()) === (await answer.clone().text())
        : !PAGES.includes(path)
    )
      return;
    await keep(cache, path, answer);
    await tidy(cache);
  });

/** Every page or none: until all are here, the browser does not put this worker in charge. */
self.addEventListener("install", (event) => {
  event.waitUntil(
    job(async (cache) => {
      let files;
      for (const path of PAGES)
        files = await keep(cache, path, await fetch(path), files);
    }).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith("unseen-offline-") && n !== CACHE)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * A page asks for copies: a whole curriculum level (F26, ADR-064) or the lesson of a saved tour. It hears
 * back on its MessageChannel after each one that is whole. One that fails does not stop the rest, and a
 * device with no room left does.
 */
self.addEventListener("message", (event) => {
  const { type, paths } = event.data ?? {};
  const [port] = event.ports;
  if (type !== "save-pages" || !Array.isArray(paths) || !port) return;
  const allowed = paths
    .filter((path) => PAGES.includes(path) || LESSON.test(path))
    .slice(0, 80);
  event.waitUntil(
    job(async (cache) => {
      let files;
      let full = false;
      for (const path of allowed) {
        try {
          files = await keep(cache, path, await fetch(path), files);
          port.postMessage({ type: "saved", path });
        } catch (error) {
          full = error?.name === "QuotaExceededError";
          if (full) break;
        }
      }
      port.postMessage({ type: "done", full });
    }),
  );
});

/** The page itself, or else its copy. One that is not here leads to Offline, which says which it was. */
async function openPage(event, { pathname, search }) {
  try {
    const answer = await fetch(event.request);
    // When a new copy cannot be made whole, the one from before stays.
    if (answer.ok)
      event.waitUntil(renew(pathname, answer.clone()).catch(() => undefined));
    return answer;
  } catch {
    const copy = await (await caches.open(CACHE)).match(pathname);
    if (copy || pathname === "/offline") return copy ?? Response.error();
    return Response.redirect(
      `/offline?wanted=${encodeURIComponent(pathname + search)}`,
    );
  }
}

async function openFile(request, { pathname }) {
  return (await (await caches.open(CACHE)).match(pathname)) ?? fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  )
    return;
  if (url.pathname.startsWith("/_next/static/"))
    event.respondWith(openFile(request, url));
  else if (request.destination === "document")
    event.respondWith(openPage(event, url));
});
