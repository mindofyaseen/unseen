import { KEY_BINDINGS } from "@unseen/engine";

/** One line of keyboard help: the keys and what they do here. */
export interface KeyLine {
  keys: string;
  does: string;
}
export interface KeyGroup {
  title: string;
  lines: KeyLine[];
}

export const SURFACE_KEYS: readonly KeyLine[] = [
  { keys: "Left / Right arrow", does: "change x" },
  { keys: "Up / Down arrow", does: "change y" },
  { keys: "Enter", does: "where you are and which way is uphill" },
  { keys: "R", does: "play this row" },
  { keys: "C", does: "play this column" },
  { keys: "D", does: "describe the surface" },
  { keys: "H", does: "go to the highest sampled point" },
  { keys: "L", does: "go to the lowest sampled point" },
  { keys: "Escape", does: "stop" },
];
/** A Find by sound round. It refuses the keys that would give the answer away, so they are not here. */
export const roundKeys = (letters: boolean, curves = 2): KeyLine[] => [
  {
    keys: "Left / Right arrow",
    does: "move along the hidden graph (Shift: fine, Ctrl: big steps)",
  },
  ...(curves > 1 ? [{ keys: "Up / Down arrow", does: "switch curves" }] : []),
  { keys: "W", does: "where am I" },
  { keys: "H", does: "hear the task again" },
  { keys: "Space or Enter", does: "lock my guess" },
  { keys: "Escape", does: "stop the round, with no score kept" },
  ...(letters
    ? [{ keys: "R", does: "after the round, hear the reveal again" }]
    : []),
];

/** The same lines as one sentence, for reading aloud. */
export const spokenKeys = (lines: readonly KeyLine[]) =>
  `${lines.map((l) => `${l.keys}: ${l.does}`).join(". ")}.`;

/** The engine's own keys, which fit the diagram on the page: answering keys only in a task. */
export function diagramKeys(task: boolean): KeyLine[] {
  return KEY_BINDINGS.flatMap(({ keys, action }) => {
    const answering = /^homework: /.test(action);
    if (/lock a guess/.test(action)) return [];
    return answering && !task
      ? []
      : [{ keys, does: action.replace(/^homework: /, "") }];
  });
}

/**
 * The keys that work on this page and no others (Motion Guide, "Personal assistant and speech").
 * `letters` is false when single-key shortcuts are off.
 */
export function keysOnPage(page: {
  path: string;
  diagram: boolean;
  task: boolean;
  letters: boolean;
}): KeyGroup[] {
  const groups: KeyGroup[] = [
    {
      title: "On every page",
      lines: [
        { keys: "Tab / Shift+Tab", does: "next or previous control" },
        ...(page.letters
          ? [
              {
                keys: "V",
                does: "speak: hold it while you talk, or tap it to start and stop",
              },
            ]
          : []),
        { keys: "Escape", does: "close what is on top" },
      ],
    },
  ];
  if (page.path.startsWith("/learn/class/test/") && page.letters)
    groups.push({
      title: "In a test",
      lines: [{ keys: "I", does: "say the time left" }],
    });
  if (page.path === "/challenge")
    groups.push({
      title: "In a round",
      lines: roundKeys(page.letters),
    });
  if (page.path === "/surface")
    groups.push({
      title: "While exploring the surface",
      lines: [...SURFACE_KEYS],
    });
  if (page.diagram)
    groups.push({
      title: "While exploring a diagram",
      lines: [
        ...diagramKeys(page.task),
        { keys: "Escape", does: "stop exploring" },
      ],
    });
  return groups;
}
