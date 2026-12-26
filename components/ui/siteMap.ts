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
  { main: PAGES.explore, more: [PAGES.surface, PAGES.library] },
  { main: PAGES.equation, more: [PAGES.photo, PAGES.pageLesson, PAGES.book] },
  { main: PAGES.learn, more: [PAGES.challenge] },
  { main: PAGES.join, more: [PAGES.studyClass, PAGES.homework] },
  { main: PAGES.teacher, more: [PAGES.embed, PAGES.impact] },
];

/** What helps on every page. */
export const HELP: readonly PageInfo[] = [
  PAGES.voice,
  PAGES.offline,
  PAGES.privacy,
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
