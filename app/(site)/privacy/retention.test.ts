import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  deletedAfter,
  KEPT_DAYS,
  keptFor,
  LIVE_CLASS_HOURS,
} from "./retention";

const root = process.cwd();
const migrations = readdirSync(join(root, "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(join(root, "migrations", f), "utf8"));
/** The clean-up as the database runs it after a deploy: the last migration that defines it. */
const cleanup = migrations
  .filter((sql) => sql.includes("function public.cleanup_expired()\nreturns"))
  .at(-1)!;
const storage = readFileSync(join(root, "infra", "environment.yaml"), "utf8");
const operations = readFileSync(join(root, "infra", "ops.yaml"), "utf8");
const number = (text: string, rule: RegExp) => Number(rule.exec(text)?.[1]);
const days = (rule: string) =>
  number(cleanup, new RegExp(`${rule}[^;]*?interval '(\\d+) days'`));

describe("the retention the pages promise", () => {
  it("is what the daily clean-up really deletes", () => {
    expect(KEPT_DAYS).toMatchObject({
      liveClass: days("from public\\.classrooms where expires_at"),
      homework: days("from public\\.submissions where created_at"),
      unfinishedPhoto: days("status <> 'done' and created_at"),
      photo: days("or created_at"),
      usageLimit: days("from public\\.usage_counters where window_start"),
      student: days("from public\\.study_students where last_seen_at"),
      round: days("from public\\.challenge_runs where created_at"),
      feedback: days("from public\\.feedback where created_at"),
    });
  });
  it("is what the storage rule really deletes", () => {
    expect(KEPT_DAYS.picture).toBe(
      number(storage, /Prefix: uploads\/\s+ExpirationInDays: (\d+)/),
    );
  });
  it("counts from the end of a live class, which is over after its hours", () => {
    const table = migrations.find((sql) =>
      sql.includes("create table public.classrooms"),
    )!;
    expect(LIVE_CLASS_HOURS).toBe(
      number(table, /expires_at\s+timestamptz[^,\n]*interval '(\d+) hours'/),
    );
  });
  it("has no end date or the number of the rule that is waiting for its deploy", () => {
    const waiting = {
      speech: number(
        storage,
        /Id: expire-everything\s+Status: Enabled\s+ExpirationInDays: (\d+)/,
      ),
      log: number(operations, /runtime-logs[^\n]*"RetentionInDays":(\d+)/),
    };
    for (const [what, rule] of Object.entries(waiting)) {
      expect(rule, what).toBeGreaterThan(0);
      expect([null, rule], what).toContain(
        KEPT_DAYS[what as keyof typeof waiting],
      );
    }
  });
});

describe("the words for a period", () => {
  it("give the days, or say that there is no end date", () => {
    expect(keptFor(30)).toBe("30 days");
    expect(keptFor(null)).toBe("No end date is set yet");
  });
  it("make a sentence of it", () => {
    expect(deletedAfter(365)).toBe("It is deleted after 365 days.");
    expect(deletedAfter(null)).toBe("No end date is set for it yet.");
  });
});
