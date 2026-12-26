/**
 * Which part of the page is being read: the last heading above the upper quarter of the window, so it
 * changes at the same place in both directions. A short last part never comes up that far. At the end
 * of the page it is therefore the last part, or the one whose heading has the focus and is in the
 * window. -1 before the first heading.
 */
export function sectionBeingRead({
  tops,
  height,
  atEnd,
  focused = -1,
}: {
  /** The top of each heading in the window, in the order of the page. */
  tops: readonly number[];
  /** The height of the window. */
  height: number;
  /** The page cannot scroll any further. */
  atEnd: boolean;
  /** The heading that has the focus, or -1. */
  focused?: number;
}): number {
  if (atEnd) {
    const top = tops[focused] ?? -1;
    return top >= 0 && top < height ? focused : tops.length - 1;
  }
  return tops.findLastIndex((top) => top <= height / 4);
}
