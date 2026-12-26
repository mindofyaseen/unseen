import { describe, expect, it } from "vitest";
import { TOPICS } from "@unseen/curriculum";
import { exploreSuggestion } from "./explore";

describe("exploreSuggestion", () => {
  it("suggests a change that moves a key point, or a walk through the key points", () => {
    let withChange = 0;
    for (const t of TOPICS) {
      const s = exploreSuggestion(t.doc);
      if (s === null) continue;
      expect(s).toMatch(/^Try this: /);
      if (s.includes("change ")) withChange++;
    }
    expect(withChange).toBeGreaterThan(0);
  });
  it("names the value, both numbers and the key point it moves", () => {
    const t = TOPICS.find(
      (x) =>
        x.doc.params.length > 0 &&
        exploreSuggestion(x.doc)?.includes("change "),
    );
    expect(t).toBeDefined();
    const s = exploreSuggestion(t!.doc)!;
    expect(s).toContain(t!.doc.params[0]!.label);
    expect(s).toMatch(/listen at the /);
  });
});
