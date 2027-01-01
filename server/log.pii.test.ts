import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Review 2026-12-31 F12: no server log line may carry a student's words. This is a static scan of the
 * source, so it also catches a log line on a path no other test runs. Every console call in server/
 * must wrap logLine (server/log.ts), and every object logged through logLine or the Bedrock call log
 * (server/ai/converse.ts) is read key by key. A key that names words (question, text, answer and the
 * like) fails, and so does a value that is such a word itself, unless only its length is logged.
 */

const ROOT = fileURLToPath(new URL(".", import.meta.url));

/** Keys that may hold what a student or a model said. */
const DENIED = /^(question|questions|query|words|text|texts|idea|ideas|answer|answers|said|spoken|message|messages|body|prompt|prompts|input|transcript|utterance|content|reply|history|fix|fixes|changes|name|firstName|studentName|core)$/i;

/** Values are read against the same words, but a bare `name` is a route or voice name on the server. */
const DENIED_VALUE = /^(question|questions|query|words|text|texts|idea|ideas|answer|answers|said|spoken|message|messages|body|prompt|prompts|input|transcript|utterance|content|reply|history|fix|fixes|changes|firstName|studentName)$/i;

/** Spread calls that are known to add only safe fields. describe(error) adds error and at. */
const SAFE_SPREAD_CALLS = /^describe\(/;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (path.endsWith(".ts") && !path.endsWith(".test.ts")) out.push(path);
  }
  return out;
}

/** Index just after the quote or template literal that starts at `start`. */
function skipString(src: string, start: number): number {
  const quote = src[start];
  let i = start + 1;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") i += 2;
    else if (c === quote) return i + 1;
    else if (quote === "`" && c === "$" && src[i + 1] === "{") i = skipBalanced(src, i + 1);
    else i++;
  }
  return i;
}

/** Index just after the bracket that closes the one at `open`. */
function skipBalanced(src: string, open: number): number {
  let depth = 0;
  let i = open;
  while (i < src.length) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      i = skipString(src, i);
      continue;
    }
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }
  return i;
}

/** Splits the inside of a bracket at its top level commas. */
function splitTop(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  let i = 0;
  while (i < inner.length) {
    const c = inner[i];
    if (c === '"' || c === "'" || c === "`") {
      i = skipString(inner, i);
      continue;
    }
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      parts.push(inner.slice(from, i));
      from = i + 1;
    }
    i++;
  }
  parts.push(inner.slice(from));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** The argument text of every call of `name(` that is not a method call or part of a longer name. */
function callArgs(src: string, name: string): { arg: string; at: number }[] {
  const out: { arg: string; at: number }[] = [];
  const re = new RegExp(`(?<![\\w$.])${name}\\(`, "g");
  for (const m of src.matchAll(re)) {
    const open = m.index + m[0].length - 1;
    const end = skipBalanced(src, open);
    out.push({ arg: src.slice(open + 1, end - 1).trim(), at: m.index });
  }
  return out;
}

const lineOf = (src: string, at: number) => src.slice(0, at).split("\n").length;

/** Problems in one logged object literal, as "key" or "value" notes. */
function checkObject(literal: string, src: string, seen: Set<string>): string[] {
  const problems: string[] = [];
  for (const part of splitTop(literal.slice(1, -1))) {
    if (part.startsWith("...")) {
      const spread = part.slice(3).trim();
      if (SAFE_SPREAD_CALLS.test(spread)) continue;
      // A conditional spread such as ...(a ? { key: a } : {}): every object literal in it is read.
      if (spread.startsWith("(")) {
        for (let i = spread.indexOf("{"); i !== -1; i = spread.indexOf("{", skipBalanced(spread, i))) {
          problems.push(...checkObject(spread.slice(i, skipBalanced(spread, i)), src, seen));
        }
        continue;
      }
      // A spread of a local object literal is read too (the Bedrock call log spreads `line`).
      const local = /^[A-Za-z_$][\w$]*$/.test(spread) ? new RegExp(`const ${spread}\\s*(?::[^=]+)?=\\s*\\{`).exec(src) : null;
      if (local && !seen.has(spread)) {
        seen.add(spread);
        const open = local.index + local[0].length - 1;
        problems.push(...checkObject(src.slice(open, skipBalanced(src, open)), src, seen));
      } else if (!local) problems.push(`spread of unknown fields: ...${spread}`);
      continue;
    }
    const colon = /^(["']?)([\w$]+)\1\s*:\s*([\s\S]*)$/.exec(part);
    const key = colon?.[2] ?? part;
    const value = colon ? (colon[3] ?? "").trim() : part;
    if (DENIED.test(key)) problems.push(`key "${key}"`);
    const root = /^([A-Za-z_$][\w$]*)/.exec(value)?.[1];
    if (root && DENIED_VALUE.test(root) && !/\.length$/.test(value)) problems.push(`value "${value.slice(0, 40)}"`);
  }
  return problems;
}

/** Keys of an exported interface, read from the source. */
function interfaceKeys(src: string, name: string): string[] {
  const m = new RegExp(`interface ${name}\\s*\\{`).exec(src);
  if (!m) return [];
  const open = m.index + m[0].length - 1;
  const body = src.slice(open + 1, skipBalanced(src, open) - 1).replace(/\/\*[\s\S]*?\*\//g, "");
  return [...body.matchAll(/^\s*([\w$]+)\??\s*:/gm)].map((k) => k[1] ?? "");
}

/** Every problem in one file, with its line. */
function scan(src: string): string[] {
  const problems: string[] = [];
  for (const { arg, at } of callArgs(src, "console\\.(?:log|error|warn|info|debug)")) {
    if (!arg.startsWith("logLine(")) problems.push(`line ${lineOf(src, at)}: console call without logLine`);
  }
  const logged = [...callArgs(src, "logLine"), ...callArgs(src, "log")];
  for (const { arg, at } of logged) {
    if (arg.startsWith("{")) {
      for (const p of checkObject(arg, src, new Set())) problems.push(`line ${lineOf(src, at)}: ${p}`);
    } else if (!/^[A-Za-z_$][\w$]*$/.test(arg)) {
      problems.push(`line ${lineOf(src, at)}: logs an expression the scan cannot read: ${arg.slice(0, 40)}`);
    }
  }
  return problems;
}

describe("server logs carry no student words (F12)", () => {
  const files = sourceFiles(ROOT);

  it("finds the log calls it is meant to read", () => {
    const withLogs = files.filter((f) => readFileSync(f, "utf8").includes("logLine("));
    expect(withLogs.length).toBeGreaterThan(10);
    expect(withLogs.map((f) => relative(ROOT, f).replace(/\\/g, "/"))).toEqual(expect.arrayContaining(["ai/converse.ts", "ai/guardrail.ts"]));
  });

  it("every logged object in server/ has only safe keys and values", () => {
    const problems = files.flatMap((f) => scan(readFileSync(f, "utf8")).map((p) => `${relative(ROOT, f)} ${p}`));
    expect(problems).toEqual([]);
  });

  it("the Bedrock call log type has no field for words", () => {
    const keys = interfaceKeys(readFileSync(join(ROOT, "ai", "converse.ts"), "utf8"), "CallLog");
    expect(keys).toContain("step");
    expect(keys.filter((k) => DENIED.test(k))).toEqual([]);
  });

  it("the scan catches a leak (self check)", () => {
    const bad = [
      'console.log(logLine({ msg: "asked", question }));',
      'console.error(logLine({ msg: "said", said: answer }));',
      'console.warn(logLine({ msg: "x", q: text.slice(0, 50) }));',
      'console.log(logLine({ msg: "x", ...extra }));',
      'console.log("student said", words);',
    ].join("\n");
    const lines = new Set(scan(bad).map((p) => p.split(":")[0]));
    expect([...lines].sort()).toEqual(["line 1", "line 2", "line 3", "line 4", "line 5"]);
    expect(scan('console.log(logLine({ msg: "ok", route: name, chars: text.length, ...describe(error), ...(v ? { version: v } : {}) }));')).toEqual([]);
    expect(scan('log({ msg: "x", ...(v ? { answer: v } : {}) });')).toEqual(['line 1: key "answer"']);
  });
});
