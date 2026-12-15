import type { Command, ExplorerMode, StepScale } from "./explorer";

/** The subset of KeyboardEvent the keymap reads, so it works with DOM events and in tests. */
export interface KeyInput {
  key: string;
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
  { keys: "L / Shift+L", action: "next or previous landmark" },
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

/** Map a key press to an action. Returns null for keys the engine does not use, so they pass through. */
export function keyToAction(e: KeyInput, mode: ExplorerMode): KeyAction | null {
  if (e.altKey) return null; // leave Alt shortcuts to the browser and screen reader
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
    case "l":
    case "L":
      return cmd({ type: e.shiftKey ? "prevLandmark" : "nextLandmark" });
    case "t":
    case "T":
      return cmd({ type: "toggleMode" });
    case "w":
    case "W":
      return cmd({ type: "whereAmI" });
    case "d":
    case "D":
      return cmd({ type: "describe" });
    case "r":
    case "R":
      return { kind: "repeat" };
    case " ":
    case "Enter":
      return { kind: "lock" };
    case "m":
    case "M":
      return { kind: "mark" };
    case "c":
    case "C":
      return e.ctrlKey || e.metaKey ? null : { kind: "connect" }; // leave Ctrl+C to copy
    case "u":
    case "U":
    case "Backspace":
      return { kind: "undo" };
    case "h":
    case "H":
    case "?":
      return { kind: "help" };
    default:
      return null;
  }
}
