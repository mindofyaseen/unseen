/**
 * Weekly backup of an environment's database rows (WA-F04). Free: it uses the Amplify CLI's own
 * `db dump`, no new AWS resource and no IAM change.
 *
 *   node tools/ops/backup.mjs --out <folder outside the repo> [--env preview|production] [--pg-dump <path>]
 *
 * The dump is data only (`--data-only`): the schema is in migrations/, so a restore deploys the
 * migrations and then loads these rows. The file holds personal data: keep it on encrypted storage,
 * never in the repository. It writes unseen-<env>-<UTC time>.sql and a .sha256 next to it, and deletes
 * nothing. The pg_dump client is the local backend image while Docker runs, or the one --pg-dump or
 * AWS_AMPLIFY_PG_DUMP_BIN names. Nothing the CLI prints is shown without hiding secrets first.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { backupFileName, checksumLine, ENVS, formatBytes, isInside, parseArgs, redact, sha256File } from "./backup-lib.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function fail(message) {
  console.error(`backup: ${message}`);
  process.exit(1);
}

/** The git common folder of the work tree a path is in, or null. Worktrees of one repo share it. */
function gitCommonDir(path) {
  let dir = resolve(path);
  while (!existsSync(dir)) dir = dirname(dir);
  const r = spawnSync("git", ["-C", dir, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" });
  return r.status === 0 ? resolve(r.stdout.trim()) : null;
}

/** Refuses a folder inside this repository or inside any work tree of it. */
export function checkOutDir(out) {
  if (isInside(out, REPO)) fail(`--out must be outside the repository (${REPO}), so the data is never committed.`);
  const ours = gitCommonDir(REPO);
  const theirs = gitCommonDir(out);
  if (ours && theirs && (theirs === ours || theirs.toLowerCase() === ours.toLowerCase())) fail("--out is inside a work tree of this repository. Pick a folder outside it.");
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2), ["env", "out", "pg-dump"]);
  } catch (error) {
    fail(error.message);
  }
  const env = args.env ?? "preview";
  if (!ENVS.includes(env)) fail(`--env must be preview or production, not "${env}".`);
  if (!args.out) fail("--out <folder> is required: a folder outside the repository, on encrypted storage.");
  const out = resolve(args.out);
  checkOutDir(out);
  mkdirSync(out, { recursive: true });

  const file = join(out, backupFileName(env));
  if (existsSync(file)) fail(`${file} already exists. Wait a minute or pick another folder.`);

  const cli = ["amplifygen3", "db", "dump", "--env", env, "--data-only", "--output-file", file];
  if (args["pg-dump"]) cli.push("--pg-dump", args["pg-dump"]);
  console.log(`backup: dumping the ${env} database rows (data only)...`);
  const started = Date.now();
  const r = spawnSync("aws", cli, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (r.error) fail(`could not run the AWS CLI: ${redact(r.error.message)}`);
  if (r.status !== 0) {
    const said = redact(`${r.stderr ?? ""}\n${r.stdout ?? ""}`).trim().split("\n").slice(-15).join("\n");
    fail(`db dump failed (exit ${r.status}).\n${said}`);
  }
  if (!existsSync(file) || statSync(file).size === 0) fail("db dump wrote no file, or an empty one.");

  const hex = sha256File(file);
  writeFileSync(`${file}.sha256`, checksumLine(hex, file));
  console.log(`backup: ${file}`);
  console.log(`backup: size ${formatBytes(statSync(file).size)}, sha256 ${hex}, took ${((Date.now() - started) / 1000).toFixed(1)} s`);
  console.log("backup: move both files to encrypted storage and note the date in the runbook log.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
