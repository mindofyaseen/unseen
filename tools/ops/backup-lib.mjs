/**
 * Pure helpers for the weekly backup and the restore drill (WA-F04). No AWS, no database, no files
 * except `sha256File`, which only reads. See tools/ops/backup.mjs and tools/ops/restore-drill.mjs.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, relative, resolve, isAbsolute } from "node:path";

export const ENVS = ["preview", "production"];

/**
 * True when `child` is `parent` or inside it. Windows paths compare without case.
 * @param {string} child
 * @param {string} parent
 * @param {string} [platform]
 */
export function isInside(child, parent, platform = process.platform) {
  const fold = (p) => (platform === "win32" ? p.toLowerCase() : p);
  const rel = relative(fold(resolve(parent)), fold(resolve(child)));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * The backup file name: unseen-<env>-<UTC yyyymmddThhmmZ>.sql
 * @param {string} env
 * @param {Date} [now]
 */
export function backupFileName(env, now = new Date()) {
  if (!ENVS.includes(env)) throw new Error(`Unknown environment "${env}". Use preview or production.`);
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}T${p(now.getUTCHours())}${p(now.getUTCMinutes())}Z`;
  return `unseen-${env}-${stamp}.sql`;
}

/** @param {Buffer | string} bytes */
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** @param {string} path */
export const sha256File = (path) => sha256(readFileSync(path));

/**
 * The line of a .sha256 file, in the format `sha256sum -c` reads.
 * @param {string} hex
 * @param {string} file
 */
export const checksumLine = (hex, file) => `${hex}  ${basename(file)}\n`;

/**
 * The checksum a .sha256 file holds, or null when it holds none.
 * @param {string} text
 */
export function parseChecksum(text) {
  const m = /^([0-9a-f]{64})\b/i.exec(text.trim());
  return m ? m[1].toLowerCase() : null;
}

/**
 * Compares a file's checksum with the one written next to it.
 * @param {string} actual
 * @param {string} sidecarText
 * @returns {{ ok: boolean, expected: string | null }}
 */
export function verifyChecksum(actual, sidecarText) {
  const expected = parseChecksum(sidecarText);
  return { ok: expected !== null && expected === actual.toLowerCase(), expected };
}

/**
 * Hides anything that looks like a database secret before a line is printed.
 * @param {string} text
 */
export function redact(text) {
  return String(text)
    .replace(/postgres(ql)?:\/\/[^\s"']+/gi, "postgres://[hidden]")
    .replace(/(password|passwd|pwd|token|secret)(["']?\s*[=:]\s*["']?)[^\s"',}]+/gi, "$1$2[hidden]");
}

/** @param {number} bytes */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The SQL that counts the rows of every table in public, as one result. */
export const ROW_COUNT_SQL = `select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text as row_count
  from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name;`;

/**
 * Reads the row counts from `local db query --all-results --output json`. Takes the last result
 * with the columns table_name and row_count; also takes a bare array of rows.
 * @param {string} json
 * @returns {{ table: string, rows: number }[]}
 */
export function parseRowCounts(json) {
  const data = JSON.parse(json);
  const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
  const isRow = (r) => r && typeof r === "object" && "table_name" in r && "row_count" in r;
  let rows = list.every(isRow) ? list : null;
  if (!rows || !list.length) {
    const results = list.filter((r) => r && Array.isArray(r.rows) && r.rows.every(isRow) && r.rows.length);
    rows = results.length ? results.at(-1).rows : [];
  }
  return rows.map((r) => ({ table: String(r.table_name), rows: Number(r.row_count ?? 0) }));
}

/**
 * The script the drill runs: in one transaction that is always rolled back, it empties the local
 * tables, loads the backup rows and counts them. Links to sign-in users are dropped first inside the
 * same transaction, because each environment has its own users. Nothing stays in the local database.
 * @param {string} dump
 */
export function drillScript(dump) {
  if (/^\s*(commit|end)\s*;/im.test(dump)) throw new Error("The backup ends a transaction itself, so the drill cannot roll it back.");
  return [
    "begin;",
    `do $$ declare r record; begin
  for r in select conrelid::regclass::text as t, conname from pg_constraint
    where contype = 'f' and connamespace = 'public'::regnamespace and confrelid::regclass::text like 'auth.%' loop
    execute format('alter table %s drop constraint %I', r.t, r.conname);
  end loop;
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('truncate table public.%I cascade', r.tablename);
  end loop;
end $$;`,
    dump,
    ROW_COUNT_SQL,
    "rollback;",
    "",
  ].join("\n");
}

/**
 * A plain text table for the terminal.
 * @param {{ table: string, rows: number }[]} counts
 */
export function formatCounts(counts) {
  const width = Math.max(5, ...counts.map((c) => c.table.length));
  const lines = [`${"table".padEnd(width)}  rows`, `${"-".repeat(width)}  ----`];
  for (const c of counts) lines.push(`${c.table.padEnd(width)}  ${c.rows}`);
  return lines.join("\n");
}

/**
 * Reads `--name value` pairs. Unknown names are refused.
 * @param {string[]} argv
 * @param {string[]} names
 */
export function parseArgs(argv, names) {
  /** @type {Record<string, string>} */
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const name = a.startsWith("--") ? a.slice(2) : null;
    if (!name || !names.includes(name)) throw new Error(`Unknown argument "${a}". Known: ${names.map((n) => `--${n}`).join(", ")}`);
    const v = argv[++i];
    if (v === undefined || v.startsWith("--")) throw new Error(`--${name} needs a value.`);
    out[name] = v;
  }
  return out;
}
