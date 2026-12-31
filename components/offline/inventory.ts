import { printMath } from "@/components/lab/format";
import { PAGES, type PageInfo } from "@/components/page/pages";
import type { RequestState } from "@/components/ui/Request";
import { keepPage, opening, type Device } from "./device";
import {
  estimateBytes,
  levelCopy,
  levelRemoval,
  saveLevel,
  type Level,
} from "./levelOffline";
import { lacking, pageOf, tourHref } from "./openable";
import type { Removal } from "./RemoveCopy";
import type { SavedTour } from "./tourCache";
import { tourLine, tourRemoval } from "./tourOffline";
import { counted, savedOn, spokenSize } from "./words";
import type { WorkerState } from "./worker";

/** A page as Offline lists it, with the one line about it. */
interface Page {
  href: string;
  title: string;
  detail: string;
}
const listed = ({ href, title, purpose }: PageInfo, more = ""): Page => ({
  href,
  title,
  detail: purpose + more,
});

/** The pages every device keeps by itself. Also in public/sw.js, which keeps Offline as well. */
export const BUILT_IN: readonly Page[] = [
  {
    href: "/",
    title: "Home and the film",
    detail: "Hear a graph. Feel its shape.",
  },
  listed(PAGES.explore),
  listed(PAGES.equation),
  listed(PAGES.surface),
  listed(PAGES.challenge),
  listed(PAGES.learn),
  listed(PAGES.voice, " Natural voices need a connection."),
  listed(PAGES.privacy),
  listed(PAGES.help),
  listed(PAGES.start),
  listed(PAGES.demo),
  listed(PAGES.v2Reader, " The sample and a WhatsApp chat are read on this device; a PDF or a page photo needs a connection."),
  listed(PAGES.v2Desk, " A WhatsApp chat works offline; a PDF needs a connection."),
  listed(PAGES.v2Scratchpad),
  listed(PAGES.v2Cloud),
  listed(PAGES.v2Track),
  listed(PAGES.v2Studio, " Missions, building, hints and challenges work offline; the AI coach needs a connection."),
  listed(PAGES.v2TourMaker),
  listed(PAGES.v2LightsOut),
];

/** What needs the internet whatever is saved: the AI, the server and other people. */
const online = ({ href, title }: PageInfo, detail: string): Page => ({
  href,
  title,
  detail,
});
export const ONLINE_ONLY: readonly Page[] = [
  online(PAGES.photo, "An AI model reads the photo on the server."),
  online(PAGES.pageLesson, "An AI model reads the page on the server."),
  online(PAGES.book, "Each page is read on the server."),
  online(PAGES.library, "Its diagrams are kept on the server."),
  online(PAGES.join, "It follows your teacher as they teach."),
  online(PAGES.homework, "Your answer goes to your teacher."),
  online(PAGES.studyClass, "Your results go to your teacher."),
  online(PAGES.teacher, "Your diagrams and classes are kept on the server."),
];

/** A curriculum level as Offline lists it. Its id opens Learn at that level. */
export interface ListedLevel extends Level {
  id: string;
}

export type Status = "Ready" | "Partly saved" | "Not saved" | "Online only";
/** The three plain groups (Design Plan, "20 Offline"). */
export type Group = "ready" | "download" | "online";
export const groupOf = (status: Status): Group =>
  status === "Ready"
    ? "ready"
    : status === "Online only"
      ? "online"
      : "download";

/** One row. Its id is its own (the level's, the tour's key, the page's path), because titles repeat. */
export interface Item {
  id: string;
  title: string;
  detail: string;
  status: Status;
  /** The one thing to do with it now, or null when there is nothing to press. */
  action: "Open" | "Save for offline" | "Retry" | null;
  /** Where Open leads. */
  href: string;
  level?: ListedLevel;
  tour?: SavedTour;
  /** How its copy goes, when there is one that the learner saved. */
  removal?: Removal;
}

function levelItem(
  level: ListedLevel,
  device: Device,
  worker: WorkerState,
): Item {
  const copy = levelCopy(level, device);
  const item = {
    id: level.id,
    title: level.title,
    href: `/learn?level=${level.id}`,
    level,
    ...(copy.own.length && { removal: levelRemoval(level) }),
  };
  const all = counted(copy.lessons, "lesson");
  if (worker === "cannot")
    return {
      ...item,
      detail: `${all}.`,
      status: "Online only",
      action: "Open",
    };
  if (!copy.missing.length) {
    const day = copy.savedAt ? `, saved ${savedOn(copy.savedAt)}` : "";
    return {
      ...item,
      detail: `${all}, ${spokenSize(copy.bytes)}${day}.`,
      status: "Ready",
      action: "Open",
    };
  }
  const rest = `about ${spokenSize(estimateBytes(copy))}`;
  return copy.own.length
    ? {
        ...item,
        detail: `${copy.saved} of ${all} saved. The rest is ${rest}.`,
        status: "Partly saved",
        action: "Retry",
      }
    : {
        ...item,
        detail: `${all}, ${rest}.`,
        status: "Not saved",
        action: "Save for offline",
      };
}

function tourItem(tour: SavedTour, device: Device, worker: WorkerState): Item {
  const line = tourLine(tour);
  const item = {
    id: tour.key,
    title: `Tour: ${tour.title}`,
    href: tourHref(tour),
    tour,
    removal: tourRemoval(tour),
  };
  switch (lacking(tour, device.pages)) {
    case null:
      return { ...item, detail: line, status: "Ready", action: "Open" };
    case "diagram":
      return {
        ...item,
        detail: `${line} Only its sound is saved. Open its diagram while you are online and save the tour again.`,
        status: "Partly saved",
        action: null,
      };
    case "page":
      return worker === "cannot"
        ? {
            ...item,
            detail: `${line} This browser cannot keep its page.`,
            status: "Online only",
            action: "Open",
          }
        : {
            ...item,
            detail: `${line} Its page is not saved yet.`,
            status: "Partly saved",
            action: "Retry",
          };
  }
}

function pageItem(page: Page, device: Device, worker: WorkerState): Item {
  const item = { id: page.href, ...page };
  if (worker === "cannot")
    return { ...item, status: "Online only", action: "Open" };
  if (device.pages.has(page.href))
    return { ...item, status: "Ready", action: "Open" };
  // While the worker is being prepared these come by themselves: there is nothing to press.
  return {
    ...item,
    status: "Not saved",
    action: worker === "ready" ? "Save for offline" : null,
  };
}

/**
 * Everything Offline lists, in reading order: what the learner can save first, then the site's own pages.
 * Only what was checked counts as ready: a level with every lesson kept, a tour whose page and diagram are
 * here, a page the worker keeps.
 */
export const inventory = (
  levels: readonly ListedLevel[],
  device: Device,
  worker: WorkerState,
): Item[] => {
  const here = opening(device, worker);
  return [
    ...levels.map((level) => levelItem(level, here, worker)),
    ...here.tours.map((tour) => tourItem(tour, here, worker)),
    ...BUILT_IN.map((page) => pageItem(page, here, worker)),
    ...ONLINE_ONLY.map((page): Item => ({
      id: page.href,
      ...page,
      status: "Online only",
      action: "Open",
    })),
  ];
};

/** Save what an item still lacks. `tell` hears how it goes. */
export async function saveItem(
  { title, href, level, tour }: Item,
  tell: (state: RequestState) => void,
): Promise<void> {
  if (level) return saveLevel(level, tell);
  const name = printMath(title);
  tell({ kind: "pending", label: `Saving ${name} for offline` });
  const opens = await keepPage(tour ? pageOf(tour) : href);
  tell(
    opens
      ? {
          kind: "done",
          label: "Saved",
          detail: "It opens with no connection.",
        }
      : {
          kind: "error",
          message: `${name} could not be saved. Check the connection, then try again.`,
        },
  );
}

/** The page a learner asked for that led here instead (`openPage` in public/sw.js), or null. */
export function wantedPage(
  { origin, search }: Pick<Location, "origin" | "search">,
  levels: readonly ListedLevel[],
): { href: string; title: string | undefined } | null {
  const wanted = new URLSearchParams(search).get("wanted");
  if (!wanted || !URL.canParse(wanted, origin)) return null;
  const url = new URL(wanted, origin);
  if (url.origin !== origin) return null;
  const title =
    [...BUILT_IN, ...ONLINE_ONLY].find((p) => p.href === url.pathname)?.title ??
    levels
      .flatMap((l) => l.topics)
      .find((t) => `/learn/${t.id}` === url.pathname)?.title;
  return { href: url.href, title };
}
