import type { Rect } from "../stage/framing";

/** A region of the desk in world units: centre (x, z) and size (width along x, depth along z). */
export interface Region {
  cx: number;
  cz: number;
  w: number;
  d: number;
}

export interface LabPose {
  pos: [number, number, number];
  target: [number, number, number];
  /** The camera's view offset, in CSS pixels, that puts the target at the box's centre. */
  offsetX: number;
  offsetY: number;
  /** Distance from the camera to the target. */
  distance: number;
}

/** A hair off vertical, so `lookAt` keeps +y as up and the desk's -z reads as screen up. */
const FLAT = 1e-4;
/** How far the 3D relief view tips the camera from straight down (radians). */
export const RELIEF_TILT = 0.62;

/**
 * The camera that shows a flat region of the desk inside a box on the screen at one uniform scale,
 * centred, as an SVG with `preserveAspectRatio="xMidYMid meet"` shows the same region: the HTML
 * marks drawn over the box and the canvas below line up exactly. `relief` (0 to 1) tips the camera
 * to see the raised plate, from a little further back.
 */
export function labPose(
  region: Region,
  box: Rect,
  view: { w: number; h: number },
  fovDeg: number,
  paperY: number,
  relief = 0,
): LabPose {
  const bw = Math.max(40, box[2] - box[0]);
  const bh = Math.max(40, box[3] - box[1]);
  const perPx = Math.max(region.w / bw, region.d / bh);
  const distance =
    ((view.h * perPx) / 2 / Math.tan((fovDeg * Math.PI) / 360)) *
    (1 + 0.18 * relief);
  const tilt = FLAT + (RELIEF_TILT - FLAT) * relief;
  return {
    pos: [
      region.cx,
      paperY + distance * Math.cos(tilt),
      region.cz + distance * Math.sin(tilt),
    ],
    target: [region.cx, paperY, region.cz],
    offsetX: view.w / 2 - (box[0] + box[2]) / 2,
    offsetY: view.h / 2 - (box[1] + box[3]) / 2,
    distance,
  };
}
