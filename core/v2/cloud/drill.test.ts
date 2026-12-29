import { describe, expect, it } from "vitest";
import type { ClassEvent, StudentFixEvent } from "@/lib/classroomProtocol";
import {
  DrillCommand, StudentFix, drillEventsFromSnapshot, fixSent, spokenDuration, studentDrillLine, studentDrillReducer,
  studentDrillStart, teacherDrillLine, teacherDrillReducer, teacherDrillStart,
} from "./drill";

type Trigger = Extract<ClassEvent, { type: "trigger_outage" }>;
const trigger: Trigger = { type: "trigger_outage", version: 4, drillId: "d1abc", scenarioId: "lambda-throttled" };
const resolved = (by: string | null, drillId = "d1abc"): Extract<ClassEvent, { type: "outage_resolved" }> => ({ type: "outage_resolved", version: 4, drillId, by });
const fix = (name: string, change = "Raise the Lambda concurrency", drillId = "d1abc"): StudentFixEvent =>
  ({ type: "student_fix_submitted", id: 1, name, drillId, fix: { changes: [change] }, at: "2026-12-29T10:00:00.000Z" });
const ALARM = /alert|alarm|emergency|danger|urgent|warning|!/i;
const sentences = (s: string) => s.split(/[.?]\s/).length;

describe("drill payloads", () => {
  it("takes a good trigger and a good resolve", () => {
    expect(DrillCommand.parse({ action: "trigger", drillId: "d1abc", scenarioId: "lambda-throttled" }).action).toBe("trigger");
    expect(DrillCommand.parse({ action: "resolve", drillId: "d1abc", by: null })).toEqual({ action: "resolve", drillId: "d1abc", by: null });
  });
  it.each([
    { action: "trigger", drillId: "d1abc", scenarioId: "Lambda Throttled" },
    { action: "trigger", drillId: "d1abc", scenarioId: "a".repeat(49) },
    { action: "trigger", drillId: "no", scenarioId: "x" },
    { action: "trigger", drillId: "d1abc/../x", scenarioId: "x" },
    { action: "trigger", drillId: "d1abc", scenarioId: "x", extra: 1 },
    { action: "resolve", drillId: "d1abc" },
    { action: "resolve", drillId: "d1abc", by: "" },
    { action: "explode", drillId: "d1abc" },
  ])("refuses %o", (body) => expect(DrillCommand.safeParse(body).success).toBe(false));

  it("holds a fix to 5 short changes", () => {
    expect(StudentFix.safeParse({ drillId: "d1abc", fix: { changes: ["Add a queue"] } }).success).toBe(true);
    expect(StudentFix.safeParse({ drillId: "d1abc", fix: { changes: [] } }).success).toBe(false);
    expect(StudentFix.safeParse({ drillId: "d1abc", fix: { changes: Array(6).fill("x") } }).success).toBe(false);
    expect(StudentFix.safeParse({ drillId: "d1abc", fix: { changes: ["x".repeat(121)] } }).success).toBe(false);
    expect(StudentFix.safeParse({ drillId: "d1abc", fix: { changes: ["  "] } }).success).toBe(false);
    expect(StudentFix.safeParse({ drillId: "d1abc", fix: { changes: ["x"], graph: {} } }).success).toBe(false);
  });
});

describe("a student's drill", () => {
  it("starts, sends a fix and hears who fixed it", () => {
    let s = studentDrillReducer(studentDrillStart, trigger, 1000);
    expect(s).toEqual({ drill: { drillId: "d1abc", scenarioId: "lambda-throttled", resolved: false, by: null }, startedAt: 1000, resolvedAt: null, submitted: false });
    expect(studentDrillReducer(s, trigger, 5000)).toBe(s); // the same event twice changes nothing
    s = fixSent(s, "d1abc");
    expect(s.submitted).toBe(true);
    expect(studentDrillReducer(s, resolved("Ali", "other"), 2000)).toBe(s);
    s = studentDrillReducer(s, resolved("Ali"), 9000);
    expect(s).toMatchObject({ drill: { resolved: true, by: "Ali" }, resolvedAt: 9000 });
    expect(fixSent(s, "d1abc")).toBe(s);
    expect(studentDrillReducer(s, resolved("Sara"), 9500)).toBe(s);
  });
  it("forgets an open drill when the class ends, and ignores other events", () => {
    const s = studentDrillReducer(studentDrillStart, trigger, 1);
    expect(studentDrillReducer(s, { type: "end", version: 5 }, 2)).toEqual(studentDrillStart);
    expect(studentDrillReducer(s, { type: "message", version: 5, text: "hi" }, 2)).toBe(s);
  });
  it("turns a polled snapshot into the events it missed", () => {
    expect(drillEventsFromSnapshot(studentDrillStart, { version: 4 })).toEqual([]);
    const d = { drillId: "d1abc", scenarioId: "lambda-throttled", resolved: true, by: "Ali" };
    expect(drillEventsFromSnapshot(studentDrillStart, { version: 4, drill: d }).map((e) => e.type)).toEqual(["trigger_outage", "outage_resolved"]);
    const open = studentDrillReducer(studentDrillStart, trigger, 1);
    expect(drillEventsFromSnapshot(open, { version: 4, drill: { ...d, resolved: false } })).toEqual([]);
  });
});

describe("the teacher's drill", () => {
  it("counts fixes, keeps the first one and times the fix from the given times", () => {
    let t = teacherDrillReducer(teacherDrillStart, trigger, 10_000);
    t = teacherDrillReducer(t, fix("Ali"), 40_000);
    t = teacherDrillReducer(t, fix("Sara"), 50_000);
    t = teacherDrillReducer(t, fix("Ali", "Add a queue"), 60_000);
    expect(t.submissions.map((s) => [s.name, s.changes[0]])).toEqual([["Sara", "Raise the Lambda concurrency"], ["Ali", "Add a queue"]]);
    expect(t.firstFix).toMatchObject({ name: "Ali", at: 40_000 });
    expect(teacherDrillReducer(t, fix("Zed", "x", "other"), 61_000)).toBe(t);
    t = teacherDrillReducer(t, resolved("Ali"), 135_000);
    expect(t).toMatchObject({ drill: { resolved: true, by: "Ali" }, resolvedAt: 135_000, timeToResolve: 125_000 });
    expect(teacherDrillReducer(t, fix("Late"), 140_000)).toBe(t);
    expect(teacherDrillReducer(t, { type: "signal", id: 2, name: "A", kind: "help", at: "" }, 1)).toBe(t);
  });
  it("starts fresh for a new drill", () => {
    const t = teacherDrillReducer(teacherDrillReducer(teacherDrillStart, trigger, 1), fix("Ali"), 2);
    const next = teacherDrillReducer(t, { ...trigger, drillId: "d2xyz" }, 3);
    expect(next).toMatchObject({ drill: { drillId: "d2xyz" }, submissions: [], firstFix: null, startedAt: 3 });
  });
});

describe("spoken lines", () => {
  it("are calm and at most two sentences", () => {
    const t1 = teacherDrillReducer(teacherDrillStart, trigger, 0);
    const t2 = teacherDrillReducer(t1, fix("Ali", "Raise the concurrency."), 1000);
    const t3 = teacherDrillReducer(t2, resolved("Ali"), 65_000);
    const lines = [
      studentDrillLine(trigger), studentDrillLine(resolved(null)), studentDrillLine(resolved("Ali"), "Ali"), studentDrillLine(resolved("Ali"), "Sara"),
      teacherDrillLine(trigger, t1), teacherDrillLine(fix("Ali", "Raise the concurrency."), t2), teacherDrillLine(resolved("Ali"), t3),
    ];
    for (const line of lines) {
      expect(line).toBeTruthy();
      expect(line).not.toMatch(ALARM);
      expect(sentences(line!)).toBeLessThanOrEqual(2);
    }
    expect(lines[0]).toBe("Practice outage: lambda throttled. Listen to the diagram and find what broke.");
    expect(lines[5]).toBe("Ali sent a fix: Raise the concurrency. This is the first fix.");
    expect(lines[6]).toBe("Ali fixed the outage. It took 1 minute 5 seconds.");
    expect(studentDrillLine({ type: "end", version: 1 })).toBeNull();
  });
  it("says durations in words", () => {
    expect(spokenDuration(45_000)).toBe("45 seconds");
    expect(spokenDuration(1_000)).toBe("1 second");
    expect(spokenDuration(120_000)).toBe("2 minutes");
  });
});
