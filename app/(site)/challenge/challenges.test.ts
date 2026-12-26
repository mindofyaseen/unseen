import { BlindfoldChallenge } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { CHALLENGES } from "./challenges";

describe("Listening game challenges", () => {
  it("offers three, each with a real target on its diagram", () => {
    expect(CHALLENGES).toHaveLength(3);
    for (const c of CHALLENGES) {
      const run = new BlindfoldChallenge(c.doc, c.spec);
      expect(run.target.kind).toBe(c.spec.target);
      expect(c.id).toMatch(/^[a-z0-9-]{1,64}$/);
      // A result names its diagram, and the page finds the challenge that was played by that name.
      expect(run.doc.id).toBe(c.id);
    }
  });

  it("names what to find without giving the answer away", () => {
    for (const c of CHALLENGES) {
      const words = `${c.find} ${c.kind}`;
      expect(words).not.toMatch(/\d/);
      expect(words).not.toContain(c.doc.meta.title);
    }
  });
});
