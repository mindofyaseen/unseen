import type { TactileLayout } from "@unseen/braille";
import { DEFAULT_HEIGHTS } from "@unseen/relief";
import type { TactileDoc } from "@unseen/tactile-schema";
import { MM_PER_UNIT, plateLayout, pointOnPlate } from "../relief/plate";
import { filmDoc, type Anchors } from "./director";

/** The world positions the director needs, from the printed plate's page. */
export const anchorsOn = (layout: TactileLayout, doc: TactileDoc): Anchors => ({
  onPlate: (at) => pointOnPlate({ layout }, doc, at),
  paperY: DEFAULT_HEIGHTS.base / MM_PER_UNIT,
  ridge: DEFAULT_HEIGHTS.data / MM_PER_UNIT,
});

/** The film's own anchors, without building its plate: for the page and the tests. */
export function filmAnchors(): Anchors {
  const doc = filmDoc();
  return anchorsOn(plateLayout(doc), doc);
}
