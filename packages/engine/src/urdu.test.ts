import { describe, expect, it } from "vitest";
import { deriveFunctionLandmarks } from "./analysis";
import { parseVoiceCommand } from "./voicecommands";
import { speechFor, toUrdu } from "./urdu";

describe("toUrdu", () => {
  it("rewrites the engine's own templates", () => {
    expect(toUrdu("Vertex at 2, minus 1")).toBe("راس، 2، منفی 1 پر");
    expect(toUrdu("Root at x equals -2")).toBe("جذر، x برابر منفی 2");
    expect(toUrdu("On Parabola at x 1.5, y 2.25")).toBe("Parabola پر، x 1.5، y 2.25");
    expect(toUrdu("Trace mode: left and right follow the curve.")).toBe("ٹریس موڈ: بائیں اور دائیں منحنی کے ساتھ چلتے ہیں۔");
  });

  it("covers every landmark the engine derives for a parabola", () => {
    const doc = {
      space: { x: { min: -5, max: 5 }, y: { min: -5, max: 5 } },
      params: [],
      elements: [{ id: "f", type: "function", expr: "x^2 - 4", label: "Parabola" }],
    } as unknown as Parameters<typeof deriveFunctionLandmarks>[0];
    const lms = deriveFunctionLandmarks(doc);
    expect(lms.length).toBeGreaterThan(2);
    for (const lm of lms) expect(toUrdu(lm.say ?? ""), lm.say).not.toMatch(/\b(at|Root|Vertex|Crosses)\b/);
  });

  it("swaps math words in free text and keeps numbers and unknown words", () => {
    expect(toUrdu("y equals x squared minus 4.")).toBe("y برابر x مربع منفی 4۔");
    expect(toUrdu("Ohm's law, 2.5 volts")).toBe("Ohm's law، 2.5 volts");
    expect(toUrdu("A parabola that opens upward. x runs from minus 2 to 6, y from minus 2 to 8.")).toBe(
      "A parabola that opens upward۔ x منفی 2 سے 6 تک، y منفی 2 سے 8 تک۔",
    );
  });

  it("leaves Urdu and English alone when English is chosen", () => {
    expect(toUrdu("راس")).toBe("راس");
    expect(speechFor("Vertex at 2, 1", "en").text).toBe("Vertex at 2, 1");
    // No Urdu voice in tests: the text is Urdu for screen readers, the browser voice keeps English.
    const out = speechFor("Vertex at 2, 1", "ur");
    expect(out.text).toBe("راس، 2، 1 پر");
    expect(out.spokenText).toBe("Vertex at 2, 1");
  });
});

describe("language by voice", () => {
  it.each([
    ["speak urdu", "urdu"],
    ["urdu", "urdu"],
    ["urdu mein bolo", "urdu"],
    ["switch to english", "english"],
    ["english please", "english"],
  ])("%s", (said, change) => {
    expect(parseVoiceCommand(said)).toEqual({ kind: "setVoice", change });
  });
});
