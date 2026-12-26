/** A screen rectangle in CSS pixels: [left, top, right, bottom]. */
export type Rect = [number, number, number, number];

/** The space between the words and the picture, in CSS pixels. */
export const WORDS_GAP = 24;

/**
 * The part of the viewport the page's text leaves clear for the picture. The text sits on the left
 * (wide screens) or on top (narrow ones); the clear area is beside it or below it, whichever gives
 * the picture more room, between the header above and the rail or footer below.
 */
export function clearArea(
  width: number,
  text: Rect | null,
  top: number,
  bottom: number,
  gap = WORDS_GAP,
): Rect {
  if (!text) return [0, top, width, bottom];
  const side: Rect = [Math.min(width, text[2] + gap), top, width, bottom];
  const below: Rect = [0, Math.max(top, text[3] + gap), width, bottom];
  const room = (r: Rect) => Math.min(r[2] - r[0], r[3] - r[1]);
  return room(side) >= room(below) ? side : below;
}

/**
 * The reference clear area, as shares of the screen height: a 1440 by 900 desktop with the film's
 * text on the left leaves 792 by 831 px. Every shot is composed for it.
 */
const REFERENCE = { w: 0.88, h: 0.92 } as const;

/**
 * How the camera frames the subject inside the clear area: the view offset that puts the camera's
 * target at the area's centre, and how far to pull back so the subject fits that area as it fits
 * the reference, in width and in height. The vertical field of view is fixed, so both are measured
 * against the screen height. `tall` is the share of the reference's height the subject really needs: a
 * graph is wide and low, so on a phone its width alone decides how large it can be.
 */
export function framing(
  width: number,
  height: number,
  clear: Rect | null,
  tall = 1,
): { offsetX: number; offsetY: number; pullBack: number } {
  const c: Rect =
    clear && clear[2] - clear[0] > 40 && clear[3] - clear[1] > 40
      ? clear
      : [0, 0, width, height];
  const cx = (c[0] + c[2]) / 2;
  const cy = (c[1] + c[3]) / 2;
  const fitW = REFERENCE.w / ((c[2] - c[0]) / height);
  const fitH = (REFERENCE.h * tall) / ((c[3] - c[1]) / height);
  const pullBack = Math.min(5, Math.max(0.8, fitW, fitH));
  return { offsetX: width / 2 - cx, offsetY: height / 2 - cy, pullBack };
}
