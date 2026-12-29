import { describe, expect, it } from "vitest";
import { CRISES } from "@/core/v2/cloud/crises";
import { DrillId, teacherDrillStart } from "@/core/v2/cloud/drill";
import type { StudentFixEvent } from "@/lib/classroomProtocol";
import { CRISIS_OPTIONS, NOBODY, isFixEvent, newDrillId, resolveBody, resolverNames, stepTeacherDrill, triggerBody } from "./drill";

const fix = (name: string, change: string, id = 1): StudentFixEvent => ({ type: "student_fix_submitted", id, name, drillId: "drill1", fix: { changes: [change] }, at: "2026-12-29T10:00:00Z" });

describe("the teacher's outage drill", () => {
  it("offers every crisis by title", () => {
    expect(CRISIS_OPTIONS.map((c) => c.id)).toEqual(CRISES.map((c) => c.id));
    expect(CRISIS_OPTIONS.every((c) => c.title.length > 0)).toBe(true);
  });
  it("makes drill ids the route accepts, different each time", () => {
    const a = newDrillId(1_767_000_000_000, () => 0);
    const b = newDrillId(1_767_000_000_000, () => 0.999999);
    expect(DrillId.safeParse(a).success).toBe(true);
    expect(DrillId.safeParse(b).success).toBe(true);
    expect(a).not.toBe(b);
  });
  it("tells a fix from a signal", () => {
    expect(isFixEvent(fix("Ali", "Add a cache"))).toBe(true);
    expect(isFixEvent({ type: "signal", id: 2, name: "Ali", kind: "help", at: "x" })).toBe(false);
  });
  it("hears the start, each fix and the end, and nothing twice", () => {
    let step = stepTeacherDrill(teacherDrillStart, { type: "trigger_outage", version: 0, drillId: "drill1", scenarioId: "traffic-rush" }, 0);
    expect(step.line).toMatch(/^Practice outage started: traffic rush/);
    step = stepTeacherDrill(step.state, fix("Sara", "More workers."), 1000);
    expect(step.line).toBe("Sara sent a fix: More workers. This is the first fix.");
    step = stepTeacherDrill(step.state, fix("Ali", "Add a cache", 2), 2000);
    expect(resolverNames(step.state)).toEqual(["Sara", "Ali"]);
    step = stepTeacherDrill(step.state, { type: "outage_resolved", version: 0, drillId: "drill1", by: "Sara" }, 45_000);
    expect(step.line).toBe("Sara fixed the outage. It took 45 seconds.");
    expect(stepTeacherDrill(step.state, fix("Ali", "late", 3), 50_000).line).toBeNull();
  });
  it("builds the drill route bodies, with nobody as null", () => {
    expect(triggerBody("drill1", "cost-leak")).toEqual({ action: "trigger", drillId: "drill1", scenarioId: "cost-leak" });
    expect(resolveBody("drill1", NOBODY)).toEqual({ action: "resolve", drillId: "drill1", by: null });
    expect(resolveBody("drill1", "Sara").by).toBe("Sara");
  });
});
