import type { CategoryConfidence, ContentCategory, TactileDoc } from "@unseen/tactile-schema";

/**
 * Per kind confidence for a photo result (Module 6.2, geometry honesty).
 *
 * Our golden set reads functions and circuits well (32 of 33) but shapes badly (7 of 17): a model
 * that reads a triangle from a photo often gets its angles or side ratios wrong. A student who hears
 * "right triangle" with confidence learns the wrong thing. So geometry from a photo is never more
 * than "low", with a suggestion to type the shape exactly, while functions and circuits keep the
 * level the whole check gave them.
 *
 * Pure: no database, no model. Used by the check step in server/ai/jobs.ts.
 */

type Level = "high" | "medium" | "low";

const RANK: Record<Level, number> = { low: 0, medium: 1, high: 2 };
const LEVELS = ["low", "medium", "high"] as const;
const lower = (a: Level, b: Level): Level => LEVELS[Math.min(RANK[a], RANK[b])]!;

export const GEOMETRY_PHOTO_REASON = "Shapes from photos are often measured wrong (7 of 17 in our tests). Check it or type the shape exactly.";
const SAME_AS_DOC = "Follows the checks of the whole diagram.";

const CHART_SUBJECT = /(^|\.)(statistics|charts?|data)(\.|$)/;
const GEOMETRY_SUBJECT = /(^|\.)geometry(\.|$)/;

/**
 * The kinds of content in a document, in a fixed order.
 *
 * - circuit: an edge with a circuit component.
 * - function: a function, or an open curve.
 * - chart: the subject says statistics or charts (bars are polygons, but they are not shapes to measure).
 * - geometry: a polygon, a segment or a closed curve when there is no function or curve and it is no
 *   chart, or any document whose subject is geometry and has no function.
 * - other: none of these (for example a tree of nodes, or points and labels alone).
 */
export function contentCategories(doc: TactileDoc): ContentCategory[] {
  const els = doc.elements;
  const subject = doc.meta.subject;
  const found = new Set<ContentCategory>();
  if (els.some((e) => e.type === "edge" && e.component)) found.add("circuit");
  const isFunction = els.some((e) => e.type === "function" || (e.type === "curve" && !e.closed));
  if (isFunction) found.add("function");
  const isChart = CHART_SUBJECT.test(subject);
  if (isChart) found.add("chart");
  const shapes = els.some((e) => e.type === "polygon" || e.type === "segment" || (e.type === "curve" && e.closed));
  if (!isFunction && !isChart && (shapes || GEOMETRY_SUBJECT.test(subject))) found.add("geometry");
  if (!found.size) found.add("other");
  return (["geometry", "function", "circuit", "chart", "other"] as const).filter((c) => found.has(c));
}

export interface CategoryResult {
  categories: CategoryConfidence[];
  /** The overall level after the geometry rule. Never higher than the level that came in. */
  overall: Level;
  /** True when geometry is in the document. */
  geometry: boolean;
}

/**
 * Per kind levels for a photo result, and the overall level.
 *
 * Decision: the overall level is capped at "medium" only when geometry is the main content, meaning
 * the only kind found. A mixed diagram (a circuit drawn next to a shape) keeps its overall level, so a
 * working circuit or graph result never gets worse; its geometry entry still says "low". Documents
 * without geometry come back with the same overall level.
 */
export function categoryConfidence(doc: TactileDoc, overall: Level): CategoryResult {
  const kinds = contentCategories(doc);
  const categories = kinds.map((category): CategoryConfidence => {
    if (category === "geometry") return { category, level: "low", reason: GEOMETRY_PHOTO_REASON, suggest: "exact_input" };
    return overall === "high" ? { category, level: overall, reason: SAME_AS_DOC } : { category, level: overall, reason: SAME_AS_DOC, suggest: "verify_by_teacher" };
  });
  const geometry = kinds.includes("geometry");
  const main = geometry && kinds.length === 1;
  return { categories, overall: main ? lower(overall, "medium") : overall, geometry };
}
