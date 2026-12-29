import { describe, expect, it } from "vitest";
import { CRISES, briefingBreaths } from "@/core/v2/cloud/crises";
import { studentDrillStart } from "@/core/v2/cloud/drill";
import { FIX_LINE_MAX, cleanChanges, crisisBriefing, fixBody, stepFromSnapshot, stepStudentDrill } from "./drill";

const crisis = CRISES[0]!;
const trigger = { type: "trigger_outage" as const, version: 3, drillId: "drill1", scenarioId: crisis.id };

describe("the student's outage drill", () => {
  it("says the start and the briefing once, then the end", () => {
    const start = stepStudentDrill(studentDrillStart, [trigger], 0, "Sara");
    expect(start.lines[0]).toMatch(/^Practice outage:/);
    expect(start.lines.slice(1)).toEqual(briefingBreaths(crisis).map((b) => b.join(" ")));
    expect(stepStudentDrill(start.state, [trigger], 1).lines).toEqual([]);
    const end = stepStudentDrill(start.state, [{ type: "outage_resolved", version: 3, drillId: "drill1", by: "Sara" }], 2, "Sara");
    expect(end.lines).toEqual(["The outage is fixed with your change. Well done."]);
    expect(end.state.drill?.resolved).toBe(true);
  });
  it("ignores other events", () => {
    const r = stepStudentDrill(studentDrillStart, [{ type: "message", version: 1, text: "hi" }], 0);
    expect(r.state).toBe(studentDrillStart);
    expect(r.lines).toEqual([]);
  });
  it("reads a drill from a polled snapshot, start and end together", () => {
    const r = stepFromSnapshot(studentDrillStart, { version: 4, drill: { drillId: "drill1", scenarioId: crisis.id, resolved: true, by: null } }, 0);
    expect(r.state.drill?.resolved).toBe(true);
    expect(r.lines.at(-1)).toBe("The outage is fixed. Well done, everyone.");
    expect(stepFromSnapshot(r.state, { version: 5, drill: r.state.drill }, 1).lines).toEqual([]);
    expect(stepFromSnapshot(studentDrillStart, { version: 1, drill: null }, 0).lines).toEqual([]);
  });
  it("knows each crisis briefing and not an unknown id", () => {
    expect(crisisBriefing(crisis.id)?.title).toBe(crisis.title);
    expect(crisisBriefing("no-such-crisis")).toBeNull();
  });
  it("cleans the fix lines as the route accepts them", () => {
    const long = "x".repeat(200);
    expect(cleanChanges(["  add   a cache ", "", " ", long, "a", "b", "c", "d"])).toEqual(["add a cache", "x".repeat(FIX_LINE_MAX), "a", "b", "c"]);
    expect(fixBody("Sara", "drill1", ["a"])).toEqual({ name: "Sara", kind: "fix", drillId: "drill1", fix: { changes: ["a"] } });
  });
});
