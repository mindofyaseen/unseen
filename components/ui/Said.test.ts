import { describe, expect, it } from "vitest";
import { languageOf } from "./Said";

describe("the language of an answer", () => {
  it("knows it by its letters, and by the chosen language where two share a script", () => {
    expect(languageOf("راس، 0، منفی 4 پر", "ur")).toBe("ur");
    expect(languageOf("الرأس عند 0", "ar")).toBe("ar");
    expect(languageOf("शीर्ष 0, ऋण 4 पर", "hi")).toBe("hi");
    expect(languageOf("Vertex at 0, minus 4", "ur")).toBeUndefined();
  });
});
