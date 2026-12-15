// WA-11: measure p50 and p95 for free, read-only routes and compare them with tools/checks/targets.json.
// Usage: node tools/checks/latency.mjs https://preview-ovj3--unseen.amplify.app [rounds]
// Never calls a paid route (AI, Polly). Exits 1 when a route misses its target or fails.
import { readFile } from "node:fs/promises";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
const rounds = Math.max(3, Number(process.argv[3] ?? 10));
if (!/^https?:\/\//.test(base)) {
  console.error("Give the base URL, for example https://preview-ovj3--unseen.amplify.app");
  process.exit(2);
}
const { routes } = JSON.parse(await readFile(new URL("./targets.json", import.meta.url), "utf8"));

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];

async function time(url) {
  const t = performance.now();
  const res = await fetch(url, { headers: { "user-agent": "unseen-latency-check" }, redirect: "follow" });
  await res.arrayBuffer();
  return { ms: performance.now() - t, ok: res.ok, status: res.status };
}

// One warm-up request per route so a cold start does not count against the target.
for (const path of Object.keys(routes)) await time(base + path).catch(() => null);

let failed = false;
const rows = [];
for (const [path, target] of Object.entries(routes)) {
  const samples = [];
  let errors = 0;
  for (let i = 0; i < rounds; i++) {
    const r = await time(base + path).catch(() => ({ ms: Infinity, ok: false, status: 0 }));
    if (!r.ok) errors++;
    samples.push(r.ms);
  }
  samples.sort((a, b) => a - b);
  const p50 = Math.round(pct(samples, 50));
  const p95 = Math.round(pct(samples, 95));
  const pass = errors === 0 && p95 <= target.p95;
  if (!pass) failed = true;
  rows.push({ route: path, p50, p95, target: target.p95, errors, result: pass ? "ok" : "MISS" });
}
console.table(rows);
process.exit(failed ? 1 : 0);
