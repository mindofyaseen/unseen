import type { Command, ExplorerMode, StepScale } from "./explorer";

/** The subset of KeyboardEvent the keymap reads, so it works with DOM events and in tests. */
export interface KeyInput {
  key: string;
  /** The place of the key ("KeyL"), so a letter works while the keyboard writes Urdu, Arabic or Hindi. */
  code?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

export type KeyAction =
  | { kind: "command"; command: Command }
  | { kind: "lock" }
  | { kind: "help" }
  | { kind: "repeat" }
  | { kind: "mark" }
  | { kind: "undo" }
  | { kind: "connect" };

export interface KeyBinding {
  keys: string;
  action: string;
}

/** Shown by the help command and in the docs. One source of truth for every UI. */
export const KEY_BINDINGS: readonly KeyBinding[] = [
  { keys: "Left / Right arrow", action: "move along x (Shift: fine, Ctrl: big steps)" },
  { keys: "Up / Down arrow", action: "free mode: move along y. Trace mode: switch curve" },
  { keys: "Home / End", action: "jump to the start or end" },
  { keys: "L / Shift+L", action: "next or previous key point" },
  { keys: "T", action: "switch between trace, free and walk mode" },
  { keys: "Walk mode", action: "trees, graphs and flowcharts: Left and Right choose a way on, Down follows it, Up goes back, Home returns to the start, End reads the whole structure" },
  { keys: "W", action: "where am I" },
  { keys: "D", action: "describe the diagram" },
  { keys: "R", action: "repeat the last message" },
  { keys: "Space or Enter", action: "lock a guess or place a mark" },
  { keys: "M", action: "homework: mark this point" },
  { keys: "C", action: "homework: select a junction, then C again on another to connect them" },
  { keys: "U or Backspace", action: "homework: undo the last mark or connection" },
  { keys: "H or ?", action: "help" },
];

function scaleOf(e: KeyInput): StepScale {
  if (e.shiftKey) return "fine";
  if (e.ctrlKey || e.metaKey) return "coarse";
  return "normal";
}

const LETTERS: ReadonlyMap<string, KeyAction> = new Map<string, KeyAction>([
  ["t", { kind: "command", command: { type: "toggleMode" } }],
  ["w", { kind: "command", command: { type: "whereAmI" } }],
  ["d", { kind: "command", command: { type: "describe" } }],
  ["r", { kind: "repeat" }],
  ["m", { kind: "mark" }],
  ["c", { kind: "connect" }],
  ["u", { kind: "undo" }],
  ["h", { kind: "help" }],
]);

/** The letter a key stands for: the one it writes, or on a keyboard that writes another script the one printed on its place. */
function letterOf({ key, code }: KeyInput): string | null {
  if (/^[a-z]$/i.test(key)) return key.toLowerCase();
  return /^[^\u0000-\u024F]$/.test(key) ? (/^Key([A-Z])$/.exec(code ?? "")?.[1]?.toLowerCase() ?? null) : null;
}

/** Map a key press to an action. Returns null for keys the engine does not use, so they pass through. */
export function keyToAction(e: KeyInput, mode: ExplorerMode): KeyAction | null {
  // Alt, and Ctrl or Command with anything but an arrow, belong to the browser and the screen reader.
  if (e.altKey || ((e.ctrlKey || e.metaKey) && !e.key.startsWith("Arrow"))) return null;
  const cmd = (command: Command): KeyAction => ({ kind: "command", command });
  const scale = scaleOf(e);
  switch (e.key) {
    case "ArrowRight":
      return cmd({ type: "move", dx: 1, scale });
    case "ArrowLeft":
      return cmd({ type: "move", dx: -1, scale });
    case "ArrowUp":
      return mode === "free" ? cmd({ type: "move", dy: 1, scale }) : cmd({ type: "nextElement" });
    case "ArrowDown":
      return mode === "free" ? cmd({ type: "move", dy: -1, scale }) : cmd({ type: "prevElement" });
    case "Home":
      return cmd({ type: "home" });
    case "End":
      return cmd({ type: "end" });
    case " ":
    case "Enter":
      return { kind: "lock" };
    case "Backspace":
      return { kind: "undo" };
    case "?":
      return { kind: "help" };
    default: {
      const letter = letterOf(e);
      if (letter === "l") return cmd({ type: e.shiftKey ? "prevLandmark" : "nextLandmark" });
      return letter ? (LETTERS.get(letter) ?? null) : null;
    }
  }
}
