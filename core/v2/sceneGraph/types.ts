import type { ElementType, LandmarkKind, SceneLayer, SceneLineStyle, Vec2 } from "@unseen/tactile-schema";

/** Version of the compiled scene. The Tactile document it comes from stays `unseen.tactile/v1`. */
export const SCENE_SCHEMA_ID = "unseen.scene/v2" as const;

/**
 * What an item is for, which decides its default layer:
 * - shape: what the diagram shows (a curve, a polygon, a circuit, a tree)
 * - reference: what places it (the axes)
 * - keypoint: a point worth finding (a root, a peak, an author's point)
 * - text: labels and the grid, which add detail
 */
export type SceneRole = "shape" | "reference" | "keypoint" | "text";

export interface SceneItem {
  /** The element's id, or `axis-x`, `axis-y`, `grid`, or the landmark's id. */
  id: string;
  kind: ElementType | "axis" | "grid" | "landmark";
  role: SceneRole;
  /** The lowest layer that shows it. Layers add up: layer 2 shows layers 1 and 2. */
  layer: SceneLayer;
  /** How a line is drawn, felt and heard. Null for things that are not lines. */
  lineStyle: SceneLineStyle | null;
  /** Short print text for Braille, or null. Shown and felt from layer 3. */
  brailleCaption: string | null;
  /** True when a person set the layer, the line style or the caption in the document. */
  authored: boolean;
}

/**
 * A stretch of x where a curve is not drawn:
 * - undefined: the formula has no value there (a square root of a negative)
 * - jump: the curve breaks, at a pole or a step
 * - off_view: the curve is outside the y range shown
 */
export interface SceneGap {
  elementId: string;
  kind: "undefined" | "jump" | "off_view";
  from: number;
  to: number;
}

/** A single missing point of a curve, for example x = 1 on (x^2 - 1)/(x - 1). `at` is where it would be. */
export interface SceneHole {
  elementId: string;
  at: Vec2;
}

export interface SceneKeyPoint {
  id: string;
  kind: LandmarkKind;
  at: Vec2;
  on: string[];
}

export interface SceneGraph {
  schema: typeof SCENE_SCHEMA_ID;
  docId: string;
  title: string;
  items: SceneItem[];
  /** The ids each layer shows, in document order. */
  layers: Record<SceneLayer, string[]>;
  gaps: SceneGap[];
  holes: SceneHole[];
  keyPoints: SceneKeyPoint[];
}

export interface SceneIssue {
  stage: "schema" | "verify" | "scene";
  message: string;
  path?: string;
  elementId?: string;
}
