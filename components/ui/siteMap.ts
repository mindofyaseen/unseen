import { PAGES, type PageInfo } from "@/components/page/pages";

/**
 * The five things you can do in Unseen (PLAN 5b, "One list of names"), in the same order in the header, in
 * the menu and at the end of Home. The first page of a group is what the group is called.
 */
export interface Group {
  main: PageInfo;
  more: readonly PageInfo[];
}

export const GROUPS: readonly Group[] = [
  { main: PAGES.explore, more: [PAGES.v2Lab, PAGES.surface, PAGES.v2Chemistry, PAGES.v2Cloud, PAGES.v2Studio, PAGES.v2TourMaker, PAGES.library] },
  { main: PAGES.equation, more: [PAGES.photo, PAGES.pageLesson, PAGES.book, PAGES.v2Reader, PAGES.v2Desk, PAGES.v2Scratchpad] },
  { main: PAGES.learn, more: [PAGES.challenge, PAGES.v2Syllabus, PAGES.v2Offline, PAGES.v2Track] },
  { main: PAGES.join, more: [PAGES.studyClass, PAGES.homework] },
  { main: PAGES.teacher, more: [PAGES.v2Class, PAGES.v2Kit, PAGES.v2Check, PAGES.v2Tlx, PAGES.embed, PAGES.impact, PAGES.v2Costs, PAGES.v2LightsOut] },
];

/** What helps on every page. */
export const HELP: readonly PageInfo[] = [
  PAGES.start,
  PAGES.demo,
  PAGES.help,
  PAGES.v2Tour,
  PAGES.voice,
  PAGES.offline,
  PAGES.accessibility,
  PAGES.privacy,
  PAGES.terms,
];

const within = (path: string, href: string) =>
  path === href || path.startsWith(`${href}/`);

/** The group a page belongs to, or -1. The most specific address wins: My study class is under Join a class. */
export function groupOf(path: string): number {
  let best = { group: -1, length: 0 };
  GROUPS.forEach(({ main, more }, group) => {
    for (const { href } of [main, ...more])
      if (within(path, href) && href.length > best.length)
        best = { group, length: href.length };
  });
  return best.group;
}
