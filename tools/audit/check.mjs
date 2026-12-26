// The production dependency audit (WA-10). It fails on every high or critical advisory in a
// dependency the running site uses, except the ones listed in ALLOWED. Each exception says why the
// advisory cannot reach Unseen and when to look at it again; once that date has passed it fails
// again, so an exception never stays by accident.
import { spawnSync } from "node:child_process";

const ALLOWED = {
  "GHSA-q747-mqgr-4gh7": {
    why: "better-auth lets a phone number be claimed before it is verified, in its phone number sign-in. Unseen signs in with email and password only (amplify.jsonc) and never turns phone number sign-in on.",
    review: "2027-02-01",
  },
};

const BLOCKING = new Set(["high", "critical"]);

// One fixed command string: npm is a script on Windows, so it needs a shell, and no input reaches it.
const run = spawnSync("npm audit --omit=dev --json", { encoding: "utf8", shell: true });
let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  console.error("npm audit gave no report.\n" + (run.stderr || run.stdout));
  process.exit(1);
}

// Every advisory appears as an object in some package's "via" list; strings there only point on.
const advisories = new Map();
for (const pkg of Object.values(report.vulnerabilities ?? {})) {
  for (const via of pkg.via ?? []) {
    if (typeof via !== "object" || !BLOCKING.has(via.severity)) continue;
    const id = String(via.url ?? "").match(/GHSA-[a-z0-9-]+/i)?.[0] ?? `npm-${via.source}`;
    advisories.set(id, { title: via.title, severity: via.severity, name: via.name, url: via.url });
  }
}

const today = new Date().toISOString().slice(0, 10);
const failing = [];
for (const [id, a] of advisories) {
  const allowed = ALLOWED[id];
  if (allowed && today <= allowed.review) {
    console.log(`Allowed until ${allowed.review}: ${id} ${a.name} (${a.severity}). ${allowed.why}`);
  } else {
    failing.push(`${id} ${a.name} (${a.severity}): ${a.title} ${a.url ?? ""}${allowed ? ` (exception expired ${allowed.review})` : ""}`);
  }
}

if (failing.length) {
  console.error(`High or critical advisories in production dependencies:\n- ${failing.join("\n- ")}`);
  process.exit(1);
}
console.log(`Audit passed: no high or critical advisory without a reasoned exception (${advisories.size} known).`);
