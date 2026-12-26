import { describe, expect, it } from "vitest";
import { named } from "./named";

describe("named", () => {
  it("shows the action and names its object after a colon", () => {
    expect(named("Start", "Straight line graphs")).toEqual({
      "aria-label": "Start: Straight line graphs",
      children: "Start",
    });
    expect(named("Answer", "task 2")["aria-label"]).toBe("Answer: task 2");
  });
});
