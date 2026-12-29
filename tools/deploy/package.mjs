/**
 * The clean package for a deploy. `aws amplifygen3 deploy` sends a whole folder to the build service, so this
 * makes a folder that holds only what the site is built from. Documents, plans, tests and tools are not
 * copied, so they cannot leave this computer.
 *
 * What a visitor can download carries no explanations either. The minifier takes the comments out of scripts
 * and styles, but not out of a shader, which is text inside a script, and nothing touches a file in `public`.
 * So those comments go here, and the package is refused when anything but a comment would change.
 *
 * Only tested code is packaged (WA-F06): the packaged files must be exactly the commit, and CI must have
 * passed for that commit on GitHub. In an emergency, UNSEEN_DEPLOY_WITHOUT_CI="<reason>" skips the CI check
 * with a warning; say why in the incident notes.
 *
 *   node tools/deploy/package.mjs <new folder outside the repo>
 *   cd <that folder>, then: aws amplifygen3 deploy -e <environment>
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FOLDERS = [
  "app",
  "components",
  "core",
  "features",
  "lib",
  "migrations",
  "packages",
  "public",
  "scenes",
  "server",
];
const FILES = [
  "amplify.jsonc",
  "next.config.ts",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
];
const KINDS = [".ts", ".tsx", ".css", ".js", ".json", ".sql", ".png", ".svg"];

/** A line that is only a comment, in a script or in a shader. */
const COMMENT_LINE = /^[ \t]*\/\/.*\r?\n/gm;
/** A block that starts on a line of its own. */
const COMMENT_BLOCK = /^[ \t]*\/\*[\s\S]*?\*\/[ \t]*\r?\n/gm;

/** The script without its comments, as the compiler sees it; the text of a shader stays as it is. */
const code = (text) =>
  ts.transpileModule(text, {
    compilerOptions: {
      removeComments: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;

function withoutComments(path, text) {
  const shader = path.startsWith("scenes/") && path.endsWith(".ts");
  if (!shader && !path.startsWith("public/")) return text;
  if (!/\.(ts|js)$/.test(path)) return text;
  const lines = text.replace(COMMENT_LINE, "");
  const bare = shader ? lines : lines.replace(COMMENT_BLOCK, "");
  if (code(bare) !== code(text).replace(COMMENT_LINE, ""))
    throw new Error(`${path}: more than comments would change`);
  if (!shader && /^[ \t]*(\/\/|\/\*)/m.test(bare))
    throw new Error(`${path}: a comment is left`);
  return bare;
}

const out = process.argv[2] && resolve(process.argv[2]);
if (!out) throw new Error("Give the new folder for the package.");
if (out === REPO || out.startsWith(join(REPO, "/")))
  throw new Error("The package belongs outside the repo.");
if (existsSync(out) && readdirSync(out).length)
  throw new Error(`${out} is not empty.`);

const git = (...args) => execFileSync("git", args, { cwd: REPO, encoding: "utf8" }).trimEnd();
const changed = git("status", "--porcelain", "--", ...FOLDERS, ...FILES);
if (changed)
  throw new Error(`Commit or put away these changes first, so the package is a tested commit:
${changed}`);
const commit = git("rev-parse", "HEAD");
const skip = process.env.UNSEEN_DEPLOY_WITHOUT_CI?.trim();
if (skip) {
  console.warn(`WARNING: CI not checked for ${commit.slice(0, 7)}. Reason given: ${skip}`);
} else {
  let runs;
  try {
    runs = JSON.parse(
      execFileSync("gh", ["run", "list", "--workflow", "CI", "--commit", commit, "--json", "status,conclusion"], {
        cwd: REPO,
        encoding: "utf8",
      }),
    );
  } catch (error) {
    throw new Error(`Could not ask GitHub about CI for ${commit.slice(0, 7)} (is gh signed in?): ${error.message}`);
  }
  if (!runs.some((run) => run.status === "completed" && run.conclusion === "success"))
    throw new Error(
      `CI has not passed for ${commit.slice(0, 7)}: ${runs.map((r) => r.conclusion || r.status).join(", ") || "no run (push it first)"}.`,
    );
  console.log(`CI passed for ${commit.slice(0, 7)}.`);
}

const known = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
  cwd: REPO,
  encoding: "utf8",
  maxBuffer: 1 << 26,
})
  .split("\n")
  .filter(Boolean);
const wanted = [...new Set(known)].filter(
  (path) =>
    existsSync(join(REPO, path)) &&
    (FILES.includes(path) ||
      (FOLDERS.includes(path.split("/")[0]) &&
        KINDS.includes(extname(path)) &&
        !/\.test\.tsx?$/.test(path))),
);
let stripped = 0;
for (const path of wanted) {
  const from = readFileSync(join(REPO, path));
  let to = from;
  if (/\.(ts|js)$/.test(path)) {
    const text = from.toString("utf8");
    const bare = withoutComments(path, text);
    if (bare !== text) {
      to = Buffer.from(bare, "utf8");
      stripped++;
    }
  }
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), to);
}
const missing = FILES.filter((f) => !wanted.includes(f));
if (missing.length) throw new Error(`Missing: ${missing.join(", ")}`);

const left = known.filter((p) => existsSync(join(REPO, p)) && !wanted.includes(p));
console.log(`${wanted.length} files in ${out}, comments taken out of ${stripped}.`);
console.log(`${left.length} files stay here:`);
const groups = Map.groupBy(left, (p) =>
  p.includes("/") && !/\.test\.tsx?$/.test(p) ? `${p.split("/")[0]}/` : /\.test\.tsx?$/.test(p) ? "unit tests" : p,
);
for (const [name, list] of [...groups].sort((a, b) => b[1].length - a[1].length))
  console.log(`  ${String(list.length).padStart(4)}  ${name}`);
