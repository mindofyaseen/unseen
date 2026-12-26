import { describe, expect, it } from "vitest";
import { deriveFunctionLandmarks } from "./analysis";
import { parseVoiceCommand } from "./voicecommands";
import { speechFor, toUrdu, translateSpeech } from "./urdu";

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
    expect(toUrdu("Ohm's law, 2.5 volts")).toBe("Ohm's law, 2.5 volts");
    expect(toUrdu("A parabola that opens upward. x runs from minus 2 to 6, y from minus 2 to 8.")).toBe(
      "A parabola that opens upward. x منفی 2 سے 6 تک، y منفی 2 سے 8 تک۔",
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

describe("more languages (F27)", () => {
  it("rewrites the engine's sentences in Hindi, Arabic, Spanish and French", () => {
    expect(translateSpeech("Vertex at 2, minus 1", "hi")).toBe("शीर्ष 2, ऋण 1 पर");
    expect(translateSpeech("Vertex at 2, minus 1", "ar")).toBe("الرأس عند 2، سالب 1");
    expect(translateSpeech("Vertex at 2, minus 1", "es")).toBe("Vértice en 2, menos 1");
    expect(translateSpeech("Vertex at 2, minus 1", "fr")).toBe("Sommet en 2, moins 1");
    expect(translateSpeech("Root at x equals -2", "es")).toBe("Raíz en x igual a menos 2");
    expect(translateSpeech("At x 1, y 2, near Parabola", "ar")).toBe("x 1، y 2، قرب Parabola");
    expect(translateSpeech("Speaking Hindi.", "hi")).toBe("अब मैं हिंदी बोलूँगा।");
  });

  it("swaps math words and punctuation, never inside a number", () => {
    expect(translateSpeech("y equals x squared minus 2.5.", "hi")).toBe("y बराबर x वर्ग ऋण 2.5।");
    expect(translateSpeech("y equals x squared.", "fr")).toBe("y égale x au carré.");
    expect(translateSpeech("x runs from minus 2 to 6, y from 0 to 8.", "es")).toBe("x va de menos 2 a 6, y de 0 a 8.");
  });

  it("translates the walk mode sentence and keeps the node after it", () => {
    expect(translateSpeech("Walk mode: left and right choose a way on, down follows it, up goes back. Start.", "fr")).toBe(
      "Mode parcours : gauche et droite choisissent un chemin, bas le suit, haut revient. Start.",
    );
  });

  it("covers every landmark the engine derives in every language", () => {
    const doc = {
      space: { x: { min: -5, max: 5 }, y: { min: -5, max: 5 } },
      params: [],
      elements: [{ id: "f", type: "function", expr: "x^2 - 4", label: "Parabola" }],
    } as unknown as Parameters<typeof deriveFunctionLandmarks>[0];
    for (const lang of ["ur", "hi", "ar", "es", "fr"] as const)
      for (const lm of deriveFunctionLandmarks(doc)) expect(translateSpeech(lm.say ?? "", lang), `${lang}: ${lm.say}`).not.toMatch(/\b(at|Root|Vertex|Crosses)\b/);
  });

  it("marks the live region with the language and keeps English for unknown text", () => {
    expect(speechFor("Vertex at 2, 1", "ar").code).toBe("ar");
    expect(speechFor("Ohm's law", "es").code).toBe("en");
  });
});

describe("sentences no table translates", () => {
  const plain = "The lowest note is 0, the highest is 42.";
  it.each(["ur", "hi", "ar", "es", "fr"] as const)("stay English to the last comma, and are marked as English, in %s", (lang) => {
    expect(translateSpeech(plain, lang)).toBe(plain);
    expect(speechFor(plain, lang)).toMatchObject({ text: plain, code: "en", lang: "en-US" });
  });

  it("keep their own punctuation beside a translated sentence", () => {
    expect(translateSpeech(`${plain} 3 key points. Press L to visit them.`, "ar")).toBe(`${plain} 3 نقاط مهمة. اضغط L لزيارتها.`);
  });
});

describe("text that is already in the language", () => {
  it("keeps its voice and its language", () => {
    expect(speechFor("یہ ایک دائرہ ہے۔", "ur")).toMatchObject({ text: "یہ ایک دائرہ ہے۔", code: "ur", lang: "ur-PK" });
  });

  it("is translated around a label written in the language", () => {
    expect(toUrdu("Now tracing پہلا خط")).toBe("اب پہلا خط پر چل رہے ہیں");
    expect(toUrdu("On پہلا خط at x 2, y minus 1")).toBe("پہلا خط پر، x 2، y منفی 1");
  });
});

describe("several sentences in one message", () => {
  it("translates each sentence of a place with several facts", () => {
    const text = "Root at x equals 0. Vertex at 0, 0. Crosses the y axis at minus 2.5.";
    expect(toUrdu(text)).toBe("جذر، x برابر 0۔ راس، 0، 0 پر۔ y محور کو منفی 2.5 پر کاٹتا ہے۔");
    expect(translateSpeech(text, "es")).toBe("Raíz en x igual a 0. Vértice en 0, 0. Corta el eje y en menos 2.5.");
  });

  it("tells how many points a long move passed, and speaks of one point as one", () => {
    expect(translateSpeech("Passed 6 key points. Root at x equals 3.", "fr")).toBe("6 points clés passés. Racine en x égal 3.");
    expect(translateSpeech("1 key point. Press L to visit it.", "es")).toBe("1 punto clave. Pulsa L para visitarlo.");
  });

  it("does not take a word of the code for a word of the language", () => {
    for (const lang of ["ur", "hi", "ar", "es", "fr"] as const) expect(translateSpeech("constructor toString", lang)).toBe("constructor toString");
  });

  it("keeps sentences together that belong together", () => {
    expect(translateSpeech("Trace mode needs a curve. This diagram has none.", "fr")).toBe("Le mode tracé a besoin d'une courbe. Ce schéma n'en a pas.");
    expect(translateSpeech("Parabola. x runs from 0 to 6, y from 0 to 8. It has 1 function. 4 key points. Press L to visit them.", "es")).toBe(
      "parábola. x va de 0 a 6, y de 0 a 8. It has 1 function. 4 puntos clave. Pulsa L para visitarlos.",
    );
  });
});

describe("more languages by voice (F27)", () => {
  it.each([
    ["speak hindi", "hindi"],
    ["hindi mein bolo", "hindi"],
    ["switch to arabic", "arabic"],
    ["speak spanish", "spanish"],
    ["habla en español", "spanish"],
    ["en français s'il vous plaît", "french"],
    ["speak french", "french"],
  ])("%s", (said, change) => {
    expect(parseVoiceCommand(said)).toEqual({ kind: "setVoice", change });
  });
});
