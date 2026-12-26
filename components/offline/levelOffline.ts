import { printMath } from "@/components/lab/format";
import type { RequestState } from "@/components/ui/Request";
import { readDevice, removePages, type Device } from "./device";
import { pageOf } from "./openable";
import type { Removal } from "./RemoveCopy";
import { savePages } from "./worker";
import { counted, NO_ROOM, spokenSize } from "./words";

/**
 * A whole curriculum level kept for offline study (F26, ADR-064). Learn and Offline both save, measure and
 * remove a level with what is here, so the two pages always say the same.
 */
export interface Level {
  title: string;
  topics: readonly { id: string; title: string }[];
}

/** What this device holds of a level, read from the stored copies. */
export interface LevelCopy {
  lessons: number;
  /** How many lessons are kept, for the level or for a saved tour, and their size. */
  saved: number;
  bytes: number;
  /** The day of the oldest: a visit online renews one lesson, not the level. Null when not known. */
  savedAt: string | null;
  /** What is still to fetch, the topic list that every level shares included. Empty when all of it opens. */
  missing: string[];
  /** The lessons kept for the level itself: they go when its copy is removed. A saved tour keeps its own. */
  own: string[];
}

/** Measured on 2026-12-22: 60 lessons, 88 KB each. The files they share came with the worker. */
const LESSON_BYTES = 90_000;

/** The size of a level's lessons that are not saved yet. */
export const estimateBytes = ({ lessons, saved }: LevelCopy) =>
  (lessons - saved) * LESSON_BYTES;

const lessonPath = (topicId: string) => `/learn/${topicId}`;

export function levelCopy(
  { topics }: Level,
  { pages, tours }: Device,
): LevelCopy {
  const lessons = topics.map((t) => lessonPath(t.id));
  const kept = lessons.filter((path) => pages.has(path));
  const forTours = new Set(tours.map(pageOf));
  const days = kept.map((path) => pages.get(path)!.savedAt);
  return {
    lessons: lessons.length,
    saved: kept.length,
    bytes: kept.reduce((sum, path) => sum + pages.get(path)!.bytes, 0),
    savedAt: days.includes(null) ? null : (days.sort()[0] ?? null),
    missing: ["/learn", ...lessons].filter((path) => !pages.has(path)),
    own: kept.filter((path) => !forTours.has(path)),
  };
}

const list = (names: readonly string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** What was really saved: said from the copies on the device, not from what was asked for. */
export function levelEnding(
  { topics }: Level,
  copy: LevelCopy,
  full: boolean,
): RequestState {
  if (!copy.missing.length)
    return {
      kind: "done",
      label: "Saved",
      detail: `${counted(copy.lessons, "lesson")}, ${spokenSize(copy.bytes)}. ${copy.lessons === 1 ? "It opens" : "They open"} with no connection.`,
    };
  const left = topics.filter((t) => copy.missing.includes(lessonPath(t.id)));
  // Two or three names help. A long list read aloud does not.
  const names =
    left.length > 0 && left.length <= 3
      ? ` Not saved yet: ${list(left.map((t) => printMath(t.title)))}.`
      : "";
  return {
    kind: "error",
    message: `${copy.saved} of ${copy.lessons} lessons saved.${names} ${
      full ? NO_ROOM : "Check the connection, then try again."
    }`,
  };
}

/** Progress is said at most this often, so a screen reader can finish the sentence before. */
const PROGRESS_MS = 3000;

/** Save what a level still misses. `tell` hears how far it is, then what is really saved. */
export async function saveLevel(
  level: Level,
  tell: (state: RequestState) => void,
): Promise<void> {
  tell({ kind: "pending", label: `Saving ${level.title} for offline` });
  const before = levelCopy(level, await readDevice());
  let { saved } = before;
  let said = Date.now();
  const { full } = await savePages(before.missing, (path) => {
    if (path === "/learn") return;
    saved++;
    if (Date.now() - said < PROGRESS_MS) return;
    said = Date.now();
    tell({
      kind: "pending",
      label: `Saved ${saved} of ${before.lessons} lessons`,
    });
  });
  const after = levelCopy(level, await readDevice());
  tell(levelEnding(level, after, full));
}

/** What removing a level's copy means, and how it is done. */
export const levelRemoval = (level: Level): Removal => ({
  name: level.title,
  means:
    "Its lessons will need a connection again. Your progress and studied topics stay on this device.",
  async remove() {
    const { own } = levelCopy(level, await readDevice());
    await removePages(own);
    const { saved } = levelCopy(level, await readDevice());
    const kept = saved
      ? ` ${saved === 1 ? "One lesson stays" : `${saved} lessons stay`} for a saved tour.`
      : "";
    return `${level.title} needs a connection again. Your progress is kept.${kept}`;
  },
});
