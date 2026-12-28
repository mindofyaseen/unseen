import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { describe, expect, it, vi } from "vitest";
import { passRatesMarkdown, reportMarkdown, runTask, simRun, type SimReport, type SimRun } from "./agent";
import { HEARD_SCRIPT, playwrightSimPage } from "./driver";
import { TASKS } from "./tasks";

vi.mock("server-only", () => ({}));

/**
 * Blind Persona Simulator, live run (F20, ADR-058). Real Bedrock calls with the developer's own AWS
 * credentials, against a running site; never part of npm test.
 *
 *   UNSEEN_SIM=1 UNSEEN_SIM_URL=http://localhost:3911 npm run sim
 *
 * UNSEEN_SIM_TASKS=explore-vertex,book-limit runs some tasks only. The report goes to
 * tools/eval/results/persona-sim.md and .json (gitignored).
 */

const here = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(here, "..", "eval", "results");
const enabled = process.env.UNSEEN_SIM === "1";
const base = process.env.UNSEEN_SIM_URL ?? "http://localhost:3911";
const only = process.env.UNSEEN_SIM_TASKS?.split(",").map((s) => s.trim());

describe.skipIf(!enabled)("Blind Persona Simulator (live model)", () => {
  it("runs the tasks and writes a report", async () => {
    const { bedrockSimModel } = await import("./model");
    const browser = await chromium.launch({ channel: process.env.UNSEEN_SIM_CHANNEL ?? "msedge" });
    const reports: SimReport[] = [];
    try {
      for (const task of TASKS.filter((t) => !only || only.includes(t.id))) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
        await context.addInitScript(HEARD_SCRIPT);
        const page = await context.newPage();
        await page.goto(new URL(task.start, base).toString());
        reports.push(await runTask(task, playwrightSimPage(page), bedrockSimModel(task)));
        await context.close();
        console.log(`${task.id}: ${reports.at(-1)!.outcome} in ${reports.at(-1)!.steps.length} steps`);
      }
    } finally {
      await browser.close();
    }
    mkdirSync(RESULTS, { recursive: true });
    writeFileSync(join(RESULTS, "persona-sim.json"), JSON.stringify(reports, null, 2));
    // The history keeps one line per run (gitignored like the rest), so the score of every run is kept.
    const historyFile = join(RESULTS, "persona-history.jsonl");
    appendFileSync(historyFile, `${JSON.stringify(simRun(reports, new Date()))}\n`);
    const history = readFileSync(historyFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as SimRun);
    writeFileSync(join(RESULTS, "persona-sim.md"), `${reportMarkdown(reports)}\n${passRatesMarkdown(history)}`);
    expect(reports.length).toBeGreaterThan(0);
  }, 900_000);
});
