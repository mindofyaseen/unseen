import { describe, expect, it } from "vitest";
import { commandsNote, naturalNote } from "./words";

describe("what the page says about natural voices", () => {
  it("never leaves a reader of another language with a choice that does nothing", () => {
    for (const [id, name] of [
      ["hi", "Hindi"],
      ["ar", "Arabic"],
      ["es", "Spanish"],
      ["fr", "French"],
      ["ur", "Urdu"],
    ] as const) {
      const note = naturalNote({ speechLanguage: id });
      expect(note).toMatch(/^Natural voices speak English only\./);
      expect(note).toMatch(/Guided tours are in English for now/);
      expect(note).toContain(`What Unseen says in ${name}`);
      // True with natural voices on and off.
      expect(note).toMatch(/a natural voice can still read them/);
    }
  });
  it("says that choosing Urdu turned them off, until the reader chooses again", () => {
    expect(
      naturalNote({ speechLanguage: "ur", beforeUrdu: "natural" }),
    ).toMatch(/choosing Urdu turned them off.*turn them on/);
    expect(
      naturalNote({ speechLanguage: "ur", beforeUrdu: "system" }),
    ).not.toMatch(/turned them off/);
  });
  it("has nothing to excuse in English", () => {
    expect(naturalNote({ speechLanguage: "en" })).not.toMatch(/only|for now/);
  });
});

describe("the language of voice commands", () => {
  it("is named apart from the language Unseen speaks", () => {
    expect(commandsNote("en")).toBe(
      "Voice commands are understood in English.",
    );
    expect(commandsNote("ur")).toBe("Voice commands are understood in Urdu.");
    expect(commandsNote("hi")).toBe(
      "Voice commands are understood in English, not in Hindi yet.",
    );
  });
});
