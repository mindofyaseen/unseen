import { keyToAction } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { v2KeyToAction, isTypingTarget, V2_KEY_BINDINGS } from "../keys/keymap";
import { AudioArbiter } from "./arbiter";
import { TEXTURES, textureEnvelope, textureGain } from "../textures/textures";

describe("Unseen 2.0 keys (1.11)", () => {
  it("gives every new key its action", () => {
    expect(v2KeyToAction({ key: "o" })).toEqual({ kind: "overview" });
    expect(v2KeyToAction({ key: "2", code: "Digit2" })).toEqual({ kind: "layer", layer: 2 });
    expect(v2KeyToAction({ key: "X", shiftKey: true })).toEqual({ kind: "extreme", back: true });
    expect(v2KeyToAction({ key: "i" })).toEqual({ kind: "intersection", back: false });
    for (const [k, kind] of [["s", "sweep"], ["b", "braille"], ["p", "sonar"], ["e", "export"]] as const) expect(v2KeyToAction({ key: k })?.kind).toBe(kind);
    expect(v2KeyToAction({ key: "u", altKey: true })).toEqual({ kind: "language" });
  });

  it("never takes a key the engine already uses, in any mode", () => {
    const keys = [..."abcdefghijklmnopqrstuvwxyz0123456789", " ", "Enter", "Backspace", "?", "ArrowLeft", "Home", "End"];
    for (const mode of ["trace", "free", "walk"] as const)
      for (const key of keys)
        for (const shiftKey of [false, true]) {
          const e = { key: shiftKey ? key.toUpperCase() : key, shiftKey };
          if (keyToAction(e, mode)) expect(v2KeyToAction(e, mode), `${mode} ${e.key}`).toBeNull();
        }
    // U stays undo; only Alt+U changes the language.
    expect(v2KeyToAction({ key: "u" })).toBeNull();
  });

  it("works on an Urdu keyboard by the key's place", () => {
    expect(v2KeyToAction({ key: "پ", code: "KeyP" })).toEqual({ kind: "sonar" });
  });

  it("leaves Ctrl and Command to the browser and the screen reader", () => {
    expect(v2KeyToAction({ key: "p", ctrlKey: true })).toBeNull();
    expect(v2KeyToAction({ key: "o", metaKey: true })).toBeNull();
  });

  it("never fires while typing", () => {
    expect(isTypingTarget({ tagName: "INPUT", getAttribute: () => "text" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT", getAttribute: () => "checkbox" })).toBe(false);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
  });

  it("documents every key once", () => {
    expect(new Set(V2_KEY_BINDINGS.map((b) => b.keys)).size).toBe(V2_KEY_BINDINGS.length);
  });
});

describe("audio collision guard (1.11, 2.3)", () => {
  it("ducks lower channels under higher ones and restores them", () => {
    const a = new AudioArbiter();
    expect(a.gainOf("tone")).toBe(1);
    const speak = a.claim("speech");
    expect(a.gainOf("tone")).toBe(0.25);
    expect(a.gainOf("speech")).toBe(1);
    speak();
    expect(a.gainOf("tone")).toBe(1);
  });

  it("silences everything but alerts while the microphone listens, and makes speech wait", () => {
    const a = new AudioArbiter();
    const mic = a.claim("mic");
    expect(a.gainOf("speech")).toBe(0);
    expect(a.gainOf("tone")).toBe(0);
    expect(a.mayStart("speech")).toBe(false);
    expect(a.mayStart("alert")).toBe(true);
    expect(a.gainOf("alert")).toBe(1);
    mic();
    expect(a.mayStart("speech")).toBe(true);
  });

  it("counts claims, ignores a double release and resets", () => {
    const a = new AudioArbiter();
    const one = a.claim("speech");
    const two = a.claim("speech");
    one();
    one();
    expect(a.state().active.has("speech")).toBe(true);
    two();
    expect(a.state().active.size).toBe(0);
    a.claim("alert");
    const seen: number[] = [];
    a.subscribe((s) => seen.push(s.active.size));
    a.reset();
    expect(seen).toEqual([1, 0]);
  });
});

describe("line style textures (1.7)", () => {
  it("keeps solid steady and beats dashed and dotted at their own rates", () => {
    expect(textureGain("solid", 123)).toBe(1);
    expect(textureGain("dashed", 50)).toBe(1);
    expect(textureGain("dashed", 200)).toBe(0);
    expect(textureGain("dotted", 20)).toBeGreaterThan(0);
    expect(textureGain("dotted", 100)).toBe(0);
    expect(TEXTURES.dashed.onMs).toBeGreaterThan(TEXTURES.dotted.onMs * 3);
  });

  it("never jumps from silence to full sound", () => {
    expect(textureGain("dashed", 0)).toBe(0);
    expect(textureGain("dashed", 2)).toBeLessThan(1);
    const env = textureEnvelope("dotted", 1000);
    expect(env[0]).toEqual([0, 0]);
    expect(env.every(([t]) => t <= 1000)).toBe(true);
  });
});
