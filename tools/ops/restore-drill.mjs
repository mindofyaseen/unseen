/**
 * Restore drill for a backup from tools/ops/backup.mjs (WA-F04). Proves a backup can be loaded and
 * times it, as evidence for the recovery time.
 *
 *   node tools/ops/restore-drill.mjs --file <backup.sql>
 *
 * It checks the .sha256 next to the file, then loads the rows into the LOCAL backend (`aws amplifygen3
 * local run` must be running) with `local db query --file`, inside one transaction that is always
 * rolled back: the local tables are emptied, the backup rows are loaded and counted. The rollback
 * puts the local data back as it was. It never touches a deployed environment and never runs
 * `local reset`. Exit 1 on a checksum mismatch, a failed load or no tables.
 *
 * The script with the rows is written to the system temp folder for the run and deleted after it.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { drillScript, formatBytes, formatCounts, parseArgs, parseRowCounts, redact, sha256File, verifyChecksum } from "./backup-lib.mjs";

function fail(message) {
  console.error(`restore drill: ${message}`);
  process.exit(1);
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2), ["file"]);
  } catch (error) {
    fail(error.message);
  }
  if (!args.file) fail("--file <backup.sql> is required.");
  const file = resolve(args.file);
  if (!existsSync(file)) fail(`${file} does not exist.`);
  if (!existsSync(`${file}.sha256`)) fail(`${file}.sha256 is missing, so the backup cannot be trusted.`);

  const started = Date.now();
  const check = verifyChecksum(sha256File(file), readFileSync(`${file}.sha256`, "utf8"));
  if (!check.ok) fail("checksum mismatch: the backup changed or is incomplete. Do not use it.");
  console.log(`restore drill: checksum ok (${formatBytes(statSync(file).size)})`);

  let script;
  try {
    script = drillScript(readFileSync(file, "utf8"));
  } catch (error) {
    fail(error.message);
  }
  const dir = mkdtempSync(join(tmpdir(), "unseen-drill-"));
  const sql = join(dir, "drill.sql");
  let r;
  try {
    writeFileSync(sql, script, { mode: 0o600 });
    console.log("restore drill: loading into the local backend (rolled back at the end)...");
    r = spawnSync("aws", ["amplifygen3", "local", "db", "query", "--file", sql, "--all-results", "--output", "json"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (r.error) fail(`could not run the AWS CLI: ${redact(r.error.message)}`);
  if (r.status !== 0) {
    const said = redact(`${r.stderr ?? ""}`).trim().split("\n").slice(-15).join("\n");
    fail(`the load failed (exit ${r.status}). Is \`aws amplifygen3 local run\` running?\n${said}`);
  }

  let counts;
  try {
    counts = parseRowCounts(r.stdout);
  } catch {
    fail("could not read the row counts from the CLI output.");
  }
  const seconds = (Date.now() - started) / 1000;
  if (!counts.length) fail("no tables were counted, so nothing was restored.");
  console.log(formatCounts(counts));
  const total = counts.reduce((sum, c) => sum + c.rows, 0);
  console.log(`restore drill: ${counts.length} tables, ${total} rows, took ${seconds.toFixed(1)} s. Write this time in the runbook log.`);
}

main();
