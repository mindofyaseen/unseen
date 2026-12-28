import { keyToAction, type ExplorerMode, type KeyInput } from "@unseen/engine";
import type { SceneLayer } from "@unseen/tactile-schema";

/**
 * Unseen 2.0 keys (item 1.11). Decision of 2026-12-28: no existing key changes meaning, every new
 * key is a letter that names its action, and every key speaks what it did. The engine's keymap is
 * asked first, so a key it already uses never reaches this map.
 */
export type V2Action =
  | { kind: "overview" }
  | { kind: "layer"; layer: SceneLayer }
  | { kind: "sweep" }
  | { kind: "extreme"; back: boolean }
  | { kind: "intersection"; back: boolean }
  | { kind: "braille" }
  | { kind: "sonar" }
  | { kind: "export" }
  | { kind: "language" };

export const V2_KEY_BINDINGS: readonly { keys: string; action: string }[] = [
  { keys: "O", action: "overview: the gist, a sweep of every curve, then how many key points there are" },
  { keys: "1, 2, 3", action: "layer 1 the shape, layer 2 adds the axes and key points, layer 3 adds the grid, labels and Braille" },
  { keys: "S", action: "sweep the current curve from left to right" },
  { keys: "X / Shift+X", action: "next or previous minimum or maximum" },
  { keys: "I / Shift+I", action: "next or previous place where two curves meet" },
  { keys: "B", action: "the Braille line for this spot" },
  { keys: "P", action: "sonar ping: echoes from what is near you" },
  { keys: "E", action: "export menu: print, emboss, 3D print, slate and stylus" },
  { keys: "Alt+U", action: "speech language: English or Urdu" },
];

/** The letter on a key's place, so a key works while the keyboard writes Urdu. */
function letterOf({ key, code }: KeyInput): string | null {
  const fromCode = /^Key([A-Z])$/.exec(code ?? "")?.[1]?.toLowerCase();
  if (/^[a-z]$/i.test(key)) return key.toLowerCase();
  return fromCode ?? null;
}

/** The Unseen 2.0 action of a key, or null when the key is the engine's or the browser's. */
export function v2KeyToAction(e: KeyInput, mode: ExplorerMode = "trace"): V2Action | null {
  if (e.altKey && !e.ctrlKey && !e.metaKey) return letterOf(e) === "u" ? { kind: "language" } : null;
  if (keyToAction(e, mode)) return null;
  if (e.ctrlKey || e.metaKey) return null;
  const digit = /^Digit([123])$/.exec(e.code ?? "")?.[1] ?? (/^[123]$/.test(e.key) ? e.key : null);
  if (digit && !e.shiftKey) return { kind: "layer", layer: Number(digit) as SceneLayer };
  switch (letterOf(e)) {
    case "o":
      return { kind: "overview" };
    case "s":
      return { kind: "sweep" };
    case "x":
      return { kind: "extreme", back: !!e.shiftKey };
    case "i":
      return { kind: "intersection", back: !!e.shiftKey };
    case "b":
      return { kind: "braille" };
    case "p":
      return { kind: "sonar" };
    case "e":
      return { kind: "export" };
    default:
      return null;
  }
}

/** True when focus is in a place that types text, where no shortcut may fire. */
export function isTypingTarget(target: { tagName?: string; isContentEditable?: boolean; getAttribute?: (n: string) => string | null } | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  const type = (target.getAttribute?.("type") ?? "text").toLowerCase();
  return !["button", "checkbox", "radio", "range", "submit", "reset"].includes(type);
}
