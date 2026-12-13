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
