import { describe, expect, it } from "vitest";
import { normalizeUrdu } from "./urduvoice";
import { parseVoiceCommand } from "./voicecommands";

const cmd = (type: string, extra: object = {}) => ({ kind: "command", command: { type, ...extra } });

describe("Urdu voice commands (ADR-059)", () => {
  it.each([
    ["اگلا نقطہ", cmd("nextLandmark")],
    ["پچھلا نقطہ۔", cmd("prevLandmark")],
    ["میں کہاں ہوں؟", cmd("whereAmI")],
    ["بیان کرو", cmd("describe")],
    ["واک موڈ", cmd("setMode", { mode: "walk" })],
    ["اوپر", cmd("move", { dy: 1 })],
    ["آخر پر جاؤ", cmd("end")],
    ["اگلی لکیر", cmd("nextElement")],
  ])("Urdu script: %s", (said, action) => {
    expect(parseVoiceCommand(said)).toEqual(action);
  });

  it("moves left and right, a little and a lot", () => {
    expect(parseVoiceCommand("بائیں")).toEqual(cmd("move", { dx: -1, scale: "normal" }));
    expect(parseVoiceCommand("آگے چلو")).toEqual(cmd("move", { dx: 1, scale: "normal" }));
    expect(parseVoiceCommand("تھوڑا دائیں")).toEqual(cmd("move", { dx: 1, scale: "fine" }));
    expect(parseVoiceCommand("بہت بائیں")).toEqual(cmd("move", { dx: -1, scale: "coarse" }));
  });

  it.each([
    ["agla nukta", cmd("nextLandmark")],
    ["main kahan hoon", cmd("whereAmI")],
    ["please dayen jao", cmd("move", { dx: 1, scale: "normal" })],
    ["thora bayen", cmd("move", { dx: -1, scale: "fine" })],
    ["ruko", { kind: "stop" }],
    ["dobara bolo", { kind: "repeat" }],
    ["shuru karo", { kind: "start" }],
    ["lock karo", { kind: "lock" }],
    ["aahista bolo", { kind: "setVoice", change: "slower" }],
    ["challenge kholo", { kind: "navigate", route: "challenge" }],
    ["kitab kholo", { kind: "navigate", route: "book" }],
  ])("Roman Urdu: %s", (said, action) => {
    expect(parseVoiceCommand(said)).toEqual(action);
  });

  it("opens pages, changes language and asks the tutor in Urdu script", () => {
    expect(parseVoiceCommand("چیلنج کھولو")).toEqual({ kind: "navigate", route: "challenge" });
    expect(parseVoiceCommand("لائبریری پر جاؤ")).toEqual({ kind: "navigate", route: "library" });
    expect(parseVoiceCommand("انگریزی میں بولو")).toEqual({ kind: "setVoice", change: "english" });
    expect(parseVoiceCommand("ٹیوٹر سے پوچھو ڈھلوان کیا ہے")).toEqual({ kind: "askTutor", question: "ڈھلوان کیا ہے" });
    expect(parseVoiceCommand("مددگار گیند")).toBeNull();
  });

  it("opens a lesson in Roman Urdu", () => {
    const resolveTopic = (p: string) => (p === "hyperbola" ? { id: "g11-math-hyperbola", title: "Hyperbola" } : null);
    expect(parseVoiceCommand("hyperbola parhao", { resolveTopic })).toEqual({ kind: "openTopic", topic: "g11-math-hyperbola", title: "Hyperbola" });
  });

  it("folds letter variants, diacritics and Urdu digits", () => {
    expect(normalizeUrdu("اگلا  نُقطہ")).toBe("اگلا نقطہ");
    expect(normalizeUrdu("كيا ۱۲")).toBe("کیا 12");
  });

  it("keeps English commands as they were", () => {
    expect(parseVoiceCommand("next point")).toEqual(cmd("nextLandmark"));
    expect(parseVoiceCommand("ask the tutor what is a slope")).toEqual({ kind: "askTutor", question: "what is a slope" });
  });
});
