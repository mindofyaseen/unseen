import { describe, expect, it } from "vitest";
import { cleanMembership } from "./learner";

describe("cleanMembership", () => {
  it("keeps a complete membership", () => {
    const m = {
      token: "t",
      studentId: "s",
      firstName: "Ali",
      classTitle: "Grade 11",
      code: "ABC234",
    };
    expect(cleanMembership(m)).toEqual(m);
  });

  it("drops missing, empty or wrong fields", () => {
    expect(cleanMembership(null)).toBeNull();
    expect(cleanMembership({ token: "t" })).toBeNull();
    expect(
      cleanMembership({
        token: "",
        studentId: "s",
        firstName: "A",
        classTitle: "C",
        code: "X",
      }),
    ).toBeNull();
    expect(
      cleanMembership({
        token: 5,
        studentId: "s",
        firstName: "A",
        classTitle: "C",
        code: "X",
      }),
    ).toBeNull();
  });
});
