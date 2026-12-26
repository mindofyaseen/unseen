import { describe, expect, it } from "vitest";
import { KEY_BINDINGS, keyToAction, type KeyInput } from "./keymap";

const command = (e: KeyInput, mode: "trace" | "free" | "walk" = "trace") => {
  const a = keyToAction(e, mode);
  return a?.kind === "command" ? a.command : (a?.kind ?? null);
};

describe("keyToAction", () => {
  it("moves with the arrows: Shift for fine, Ctrl or Command for big steps", () => {
    expect(command({ key: "ArrowRight" })).toEqual({ type: "move", dx: 1, scale: "normal" });
    expect(command({ key: "ArrowLeft", shiftKey: true })).toEqual({ type: "move", dx: -1, scale: "fine" });
    expect(command({ key: "ArrowLeft", ctrlKey: true })).toEqual({ type: "move", dx: -1, scale: "coarse" });
    expect(command({ key: "ArrowUp", metaKey: true }, "free")).toEqual({ type: "move", dy: 1, scale: "coarse" });
    expect(command({ key: "ArrowUp" })).toEqual({ type: "nextElement" });
    expect(command({ key: "ArrowDown" }, "walk")).toEqual({ type: "prevElement" });
  });

  it("knows every letter of the help, small and capital", () => {
    const letters: Record<string, unknown> = {
      l: { type: "nextLandmark" }, t: { type: "toggleMode" }, w: { type: "whereAmI" }, d: { type: "describe" },
      r: "repeat", m: "mark", c: "connect", u: "undo", h: "help",
    };
    for (const [key, does] of Object.entries(letters)) {
      expect(command({ key }), key).toEqual(does);
      expect(command({ key: key.toUpperCase() }), key).toEqual(does);
    }
    expect(command({ key: "L", shiftKey: true })).toEqual({ type: "prevLandmark" });
    const named = KEY_BINDINGS.flatMap((b) => b.keys.match(/\b[A-Z]\b/g) ?? []);
    expect(new Set(named.map((k) => k.toLowerCase()))).toEqual(new Set(Object.keys(letters)));
  });

  it("leaves the shortcuts of the browser and the screen reader alone", () => {
    for (const key of ["r", "l", "t", "w", "d", "h", "u", "m", "c", "Home", "End", "Enter", " ", "Backspace"]) {
      expect(keyToAction({ key, ctrlKey: true }, "trace"), `Ctrl+${key}`).toBeNull();
      expect(keyToAction({ key, metaKey: true }, "trace"), `Command+${key}`).toBeNull();
      expect(keyToAction({ key, altKey: true }, "trace"), `Alt+${key}`).toBeNull();
    }
  });

  it("works while the keyboard writes Urdu, Arabic or Hindi", () => {
    expect(command({ key: "\u0644", code: "KeyL" })).toEqual({ type: "nextLandmark" }); // lam
    expect(command({ key: "\u0932", code: "KeyW" })).toEqual({ type: "whereAmI" });
    expect(command({ key: "\u0644", code: "KeyL", shiftKey: true })).toEqual({ type: "prevLandmark" });
    expect(command({ key: "\u0644" })).toBeNull();
    // A Latin layout that puts another letter on the key: the letter it writes counts.
    expect(command({ key: "z", code: "KeyW" })).toBeNull();
    expect(command({ key: "w", code: "KeyZ" })).toEqual({ type: "whereAmI" });
  });

  it("lets every other key pass", () => {
    for (const key of ["a", "Tab", "Escape", "F5", "1", "constructor"]) expect(command({ key }), key).toBeNull();
  });
});
