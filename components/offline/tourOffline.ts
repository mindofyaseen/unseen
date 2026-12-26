import { printMath } from "@/components/lab/format";
import { forgetTour } from "./device";
import type { Removal } from "./RemoveCopy";
import type { SavedTour } from "./tourCache";
import { counted, savedOn, spokenSize } from "./words";

/** What tells a saved tour from another one with the same title. */
export const tourLine = ({ voice, steps, bytes, savedAt }: SavedTour) =>
  `${voice ? `Narrated by ${voice}. ` : ""}${counted(steps.length, "step")}, ${spokenSize(bytes)}, saved ${savedOn(savedAt, true)}.`;

/** What removing a saved tour means, and how it is done. The same beside its diagram and on Offline. */
export function tourRemoval(tour: SavedTour): Removal {
  const name = `the ${printMath(tour.title)} tour`;
  return {
    name,
    means: `${tourLine(tour)} Its sound and its diagram go from this device. The tour still plays online.`,
    async remove() {
      await forgetTour(tour.key);
      return `${name[0]!.toUpperCase()}${name.slice(1)} is gone from this device. It still plays online.`;
    },
  };
}
