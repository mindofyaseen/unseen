import { describe, expect, it } from "vitest";
import { validateGraph } from "../graph";
import { roleOf } from "../curriculum";
import { MISSIONS, missionById, nearestMission } from "./missions";

describe("missions", () => {
  it("has the six missions", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["audio-library", "homework-reader", "shop-orders", "newspaper", "class-quiz", "lost-found"]);
  });
  it.each(MISSIONS.map((m) => [m.id, m] as const))("%s has a valid plan with a visitor and its holes", (_id, m) => {
    const check = validateGraph(m.plan);
    expect(check.ok, check.issues.map((i) => i.message).join(" ")).toBe(true);
    expect(m.plan.nodes.some((n) => roleOf(n) === "visitor")).toBe(true);
    expect(m.holes.length).toBeGreaterThanOrEqual(1);
    expect(m.holes.length).toBeLessThanOrEqual(2);
    for (const h of m.holes) expect(m.plan.nodes.filter((n) => roleOf(n) === h)).toHaveLength(1);
    expect(m.story.split(/\. /).length).toBe(2);
    expect(m.hints).toHaveLength(3);
  });
  it("finds missions by id and by words", () => {
    expect(missionById("newspaper")?.title).toMatch(/newspaper/);
    expect(missionById("nope")).toBeUndefined();
    expect(nearestMission("I want a quiz for my class").id).toBe("class-quiz");
    expect(nearestMission("parents ordering pens from a shop").id).toBe("shop-orders");
    expect(nearestMission("WhatsApp homework photo").id).toBe("homework-reader");
    expect(nearestMission("zzz").id).toBe("audio-library");
  });
});
