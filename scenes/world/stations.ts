/**
 * The five stations of the tactile STEM world (ADR-043) and where the camera stands for each.
 * Pure data, shared by the page (which lists the stations as sections) and the 3D scene.
 * World units are centimetres; the table is the x, z plane with +y up.
 */
export type Vec3 = [number, number, number];

export interface Station {
  id: "curve" | "circuit" | "plate" | "braille" | "classroom";
  title: string;
  /** Centre of the station on the table. */
  at: Vec3;
  /** Link to the real feature behind the station. */
  href: string;
}

const GAP = 11;

export const STATIONS: readonly Station[] = [
  { id: "curve", title: "Hear a graph", at: [-2 * GAP, 0, 0], href: "/world#lab" },
  { id: "circuit", title: "Walk a circuit", at: [-GAP, 0, -4], href: "/reference/explore?preset=preset-series-circuit" },
  { id: "plate", title: "Print it and touch it", at: [0, 0, 0], href: "/reference/explore" },
  { id: "braille", title: "Feel it on a Braille display", at: [GAP, 0, -4], href: "/reference/explore" },
  { id: "classroom", title: "Learn together", at: [2 * GAP, 0, 0], href: "/reference/join" },
];

export interface CameraPose {
  position: Vec3;
  target: Vec3;
}

/** The whole table from above, shown before any station is chosen. */
export const OVERVIEW: CameraPose = { position: [0, 30, 34], target: [0, 0, -2] };

/** A three quarter view of one station, a little above and in front of it. */
export function cameraFor(index: number | null): CameraPose {
  if (index === null) return OVERVIEW;
  const s = STATIONS[Math.max(0, Math.min(STATIONS.length - 1, index))]!;
  const [x, , z] = s.at;
  return { position: [x + 1.5, 7.5, z + 10], target: [x, 0.6, z] };
}

/**
 * Where on the camera rail (0 to 1) a scroll progress sits (ADR-049). The rail runs through the
 * overview and then each station, so -1 is the overview, 0 the first station and the last index
 * the end; fractions lie between them. Out of range values stay at the ends.
 */
export function railT(progress: number): number {
  return Math.max(0, Math.min(1, (progress + 1) / STATIONS.length));
}

/**
 * Scroll progress from the page: given the vertical centres of the hero and of each station
 * section (in that order) and the line the reader looks at (the middle of the screen), returns
 * -1 at the hero, i at station i, and fractions between neighbours.
 */
export function scrollProgress(centres: readonly number[], line: number): number {
  if (centres.length === 0) return -1;
  if (line <= centres[0]!) return -1;
  const last = centres.length - 1;
  if (line >= centres[last]!) return last - 1;
  for (let i = 0; i < last; i++) {
    const a = centres[i]!;
    const b = centres[i + 1]!;
    if (line >= a && line < b) return i - 1 + (line - a) / (b - a || 1);
  }
  return last - 1;
}

