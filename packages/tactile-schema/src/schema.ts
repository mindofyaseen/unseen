import { z } from "zod";

/** Identifier of this schema version. Every document carries it. */
export const TACTILE_SCHEMA_ID = "unseen.tactile/v1" as const;

const finite = z.number().finite();

/** A 2D coordinate in the document's own units: [x, y]. */
export const Vec2 = z.tuple([finite, finite]);
export type Vec2 = z.infer<typeof Vec2>;

/** Element and landmark ids: start with a letter, then letters, digits, "_" or "-". */
export const Id = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/, "ids start with a letter and use letters, digits, _ or -");

export const Axis = z
  .object({
    min: finite,
    max: finite,
    label: z.string().max(40).optional(),
    unit: z.string().max(20).nullable().optional(),
  })
  .refine((a) => a.min < a.max, { message: "axis min must be less than max" });
export type Axis = z.infer<typeof Axis>;

export const Space = z.object({
  dimensions: z.literal(2),
  x: Axis,
  y: Axis,
  grid: z
    .object({
      major: finite.positive(),
      minor: finite.positive().optional(),
    })
    .optional(),
});
export type Space = z.infer<typeof Space>;

/** Physical relief hints used by STL and swell paper export. */
export const Relief = z.object({
  heightMm: finite.min(0.2).max(3),
  texture: z.string().max(40).optional(),
});

/**
 * Scene graph v2 hints (Unseen 2.0). All optional, so every v1 document stays valid. A person sets
 * them; a model never does (server/ai/extract.ts strips them). Left out, the scene compiler in
 * core/v2/sceneGraph picks a default from the element's type.
 */
export const LAYER_IDS = [1, 2, 3] as const;
/** 1: the shape alone. 2: with the axes and the key points. 3: everything, with the grid, labels and Braille. */
export const SceneLayer = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type SceneLayer = z.infer<typeof SceneLayer>;
/** How a line is drawn, felt and heard. A gap where a curve is not defined is found by the compiler, not set here. */
export const SceneLineStyle = z.enum(["solid", "dashed", "dotted"]);
export type SceneLineStyle = z.infer<typeof SceneLineStyle>;
/** The element's own words for a Braille label: short, in print letters, numbers and punctuation. */
export const BrailleCaption = z.string().trim().min(1).max(80);

/** The scene graph v2 keys of an element. A model's output is cleaned of them. */
export const AUTHOR_KEYS = ["layer", "lineStyle", "brailleCaption"] as const;

const ElementBase = {
  id: Id,
  label: z.string().max(200).optional(),
  /** Timbre override for sonification, for example "sine", "triangle", "bell". */
  sound: z.string().max(40).optional(),
  relief: Relief.optional(),
  layer: SceneLayer.optional(),
  lineStyle: SceneLineStyle.optional(),
  brailleCaption: BrailleCaption.optional(),
};

export const FunctionElement = z.object({
  ...ElementBase,
  type: z.literal("function"),
  /** Expression in x, using math.js syntax. May reference params by id, for example "a*x^2 + b*x + c". */
  expr: z.string().min(1).max(500),
  domain: z.tuple([finite, finite]).optional(),
});

export const CurveElement = z.object({
  ...ElementBase,
  type: z.literal("curve"),
  points: z.array(Vec2).min(2).max(5000),
  closed: z.boolean().default(false),
});

export const PointElement = z.object({
  ...ElementBase,
  type: z.literal("point"),
  at: Vec2,
  style: z.enum(["dot", "hollow", "cross"]).default("dot"),
});

export const SegmentElement = z.object({
  ...ElementBase,
  type: z.literal("segment"),
  from: Vec2,
  to: Vec2,
  arrow: z.boolean().default(false),
});

export const PolygonElement = z.object({
  ...ElementBase,
  type: z.literal("polygon"),
  points: z.array(Vec2).min(3).max(1000),
});

export const NodeElement = z.object({
  ...ElementBase,
  type: z.literal("node"),
  at: Vec2,
});

export const CircuitComponent = z.enum([
  "wire",
  "resistor",
  "battery",
  "capacitor",
  "inductor",
  "switch",
  "bulb",
  "diode",
  "ammeter",
  "voltmeter",
]);

export const EdgeElement = z.object({
  ...ElementBase,
  type: z.literal("edge"),
  from: Id,
  to: Id,
  directed: z.boolean().default(false),
  component: CircuitComponent.optional(),
  /** Human readable value with unit, for example "100 ohm" or "9 V". */
  value: z.string().max(40).optional(),
});

export const LabelElement = z.object({
  ...ElementBase,
  type: z.literal("label"),
  at: Vec2,
  text: z.string().min(1).max(500),
  /** Optional LaTeX source when the label is math. Used for Nemeth and UEB Braille. */
  math: z.string().max(500).optional(),
});

export const RegionElement = z.object({
  ...ElementBase,
  type: z.literal("region"),
  points: z.array(Vec2).min(3).max(1000),
  texture: z.string().max(40).optional(),
});

export const Element = z.discriminatedUnion("type", [
  FunctionElement,
  CurveElement,
  PointElement,
  SegmentElement,
  PolygonElement,
  NodeElement,
  EdgeElement,
  LabelElement,
  RegionElement,
]);
export type Element = z.infer<typeof Element>;
export type ElementType = Element["type"];

export const LandmarkKind = z.enum([
  "vertex",
  "root",
  "intercept",
  "intersection",
  "max",
  "min",
  "inflection",
  "node",
  "corner",
  "custom",
]);
export type LandmarkKind = z.infer<typeof LandmarkKind>;

export const Landmark = z.object({
  id: Id,
  kind: LandmarkKind,
  at: Vec2,
  /** Ids of the elements this landmark belongs to. */
  on: z.array(Id).max(8).optional(),
  /** What the engine says when the user reaches it. */
  say: z.string().max(200).optional(),
});
export type Landmark = z.infer<typeof Landmark>;

export const Param = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/, "param ids are lowercase identifiers"),
    label: z.string().max(80),
    value: finite,
    min: finite,
    max: finite,
    step: finite.positive(),
  })
  .refine((p) => p.min <= p.value && p.value <= p.max, {
    message: "param value must be within [min, max]",
  });
export type Param = z.infer<typeof Param>;

export const Narration = z.object({
  summary: z.string().max(500),
  tour: z.array(z.string().max(300)).max(30).default([]),
});

export const Task = z.object({
  kind: z.enum(["move_landmark", "mark_points", "connect", "set_params", "free"]),
  prompt: z.string().min(1).max(1000),
  /** Kind-specific target, validated by the grader for that kind. */
  target: z.record(z.string(), z.unknown()).optional(),
});
export type Task = z.infer<typeof Task>;

export const Confidence = z.enum(["high", "medium", "low"]);
export const VerificationStatus = z.enum(["draft", "ai_verified", "teacher_verified"]);

/** The kinds of content a diagram can hold, for per kind confidence. */
export const ContentCategory = z.enum(["geometry", "function", "circuit", "chart", "other"]);
export type ContentCategory = z.infer<typeof ContentCategory>;

/**
 * How sure the pipeline is about one kind of content in the diagram (Module 6.2). Written by the server
 * after a photo check, never by a model. `suggest` names the next step for a teacher: type the shape
 * exactly, or check it by hand.
 */
export const CategoryConfidence = z.object({
  category: ContentCategory,
  level: Confidence,
  reason: z.string().min(1).max(300),
  suggest: z.enum(["exact_input", "verify_by_teacher"]).optional(),
});
export type CategoryConfidence = z.infer<typeof CategoryConfidence>;

export const Meta = z.object({
  title: z.string().min(1).max(200),
  /** Dotted subject taxonomy, for example "math.functions" or "physics.circuits". */
  subject: z.string().regex(/^[a-z]+(\.[a-z_]+)*$/, "subject is a dotted lowercase path"),
  locale: z.string().min(2).max(10).default("en"),
  source: z
    .object({
      kind: z.enum(["photo", "equation", "template", "manual"]),
      imageKey: z.string().max(500).nullable().optional(),
    })
    .default({ kind: "manual" }),
  confidence: Confidence.default("high"),
  /** Optional, one entry per kind of content. Older documents have none. */
  categoryConfidence: z
    .array(CategoryConfidence)
    .max(5)
    .refine((list) => new Set(list.map((c) => c.category)).size === list.length, { message: "each category appears once" })
    .optional(),
  verification: z
    .object({
      status: VerificationStatus,
      report: z.record(z.string(), z.unknown()).optional(),
    })
    .default({ status: "draft" }),
});

export const TactileDocSchema = z
  .object({
    schema: z.literal(TACTILE_SCHEMA_ID),
    id: z.string().min(1).max(64),
    meta: Meta,
    space: Space,
    elements: z.array(Element).min(1).max(500),
    landmarks: z.array(Landmark).max(200).default([]),
    params: z.array(Param).max(20).default([]),
    narration: Narration.optional(),
    task: Task.nullable().optional(),
  })
  .superRefine((doc, ctx) => {
    const elementIds = new Set<string>();
    doc.elements.forEach((el, i) => {
      if (elementIds.has(el.id)) {
        ctx.addIssue({ code: "custom", path: ["elements", i, "id"], message: `duplicate element id "${el.id}"` });
      }
      elementIds.add(el.id);
    });

    const nodeIds = new Set(doc.elements.filter((e) => e.type === "node").map((e) => e.id));
    doc.elements.forEach((el, i) => {
      if (el.type !== "edge") return;
      for (const end of ["from", "to"] as const) {
        if (!nodeIds.has(el[end])) {
          ctx.addIssue({
            code: "custom",
            path: ["elements", i, end],
            message: `edge ${end} "${el[end]}" is not a node id`,
          });
        }
      }
    });

    const landmarkIds = new Set<string>();
    doc.landmarks.forEach((lm, i) => {
      if (landmarkIds.has(lm.id)) {
        ctx.addIssue({ code: "custom", path: ["landmarks", i, "id"], message: `duplicate landmark id "${lm.id}"` });
      }
      landmarkIds.add(lm.id);
      lm.on?.forEach((ref, j) => {
        if (!elementIds.has(ref)) {
          ctx.addIssue({
            code: "custom",
            path: ["landmarks", i, "on", j],
            message: `landmark refers to unknown element "${ref}"`,
          });
        }
      });
    });

    const paramIds = new Set<string>();
    doc.params.forEach((p, i) => {
      if (paramIds.has(p.id)) {
        ctx.addIssue({ code: "custom", path: ["params", i, "id"], message: `duplicate param id "${p.id}"` });
      }
      paramIds.add(p.id);
    });
  });

/** A validated Tactile document (defaults applied). */
export type TactileDoc = z.infer<typeof TactileDocSchema>;
/** The shape accepted as input before defaults are applied. */
export type TactileDocInput = z.input<typeof TactileDocSchema>;
