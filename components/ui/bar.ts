/** Where the menu bar is: in its place at the top of the page, away, or back over the page. */
export type Bar = "top" | "away" | "over";

/** This far down puts it away, this far up brings it back: a trembling thumb changes nothing. */
const DOWN = 8;
const UP = 12;

/** The bar on a page that opens at `y`: after a reload or Back it may stand further down, with the bar over it. */
export const barAt = (y: number): [Bar, number] =>
  y > 0 ? ["over", y] : ["top", 0];

/**
 * The bar after the page has scrolled to `y`, and the furthest place on this way, which the next step is
 * measured from (PLAN 5b, "The menu bar"): it goes as you read down and is back as soon as you scroll up.
 */
export function barAfter(
  y: number,
  [bar, far]: readonly [Bar, number],
): [Bar, number] {
  if (y <= 0) return ["top", 0];
  if (bar !== "away") {
    if (y > far + DOWN) return ["away", y];
    return [bar, bar === "over" ? Math.min(far, y) : far];
  }
  return y < far - UP ? ["over", y] : ["away", Math.max(far, y)];
}
