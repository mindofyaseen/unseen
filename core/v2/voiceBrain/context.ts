import { VOICE_ROUTES, type RouteId } from "@unseen/engine";
import { z } from "zod";

/**
 * The voice brain's rolling session context. The browser keeps it, changes it with `applyEvent` as
 * the student moves around the site and sends it with a phrase the local router could not place.
 * It holds ids, positions and counts only, never the text of a document or a step, so it is small,
 * private and safe to put in a prompt. The server checks it with `parseBrainContext` before use.
 */

/** How many recent actions the context remembers. */
export const HISTORY_LIMIT = 5;

/** The kinds of document the reader opens. */
export const DOCUMENT_KINDS = ["pdf", "page", "lesson", "homework"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** Diagram layers: 1 the shape, 2 the key points, 3 everything. */
export const LAYERS = [1, 2, 3] as const;
export type Layer = (typeof LAYERS)[number];

/** Upper bounds, so a context from the browser stays small. */
export const CONTEXT_LIMITS = { blockIndex: 100_000, charOffset: 10_000_000, steps: 500, nodes: 200 } as const;

const ROUTE_IDS = VOICE_ROUTES.map((r) => r.id) as [RouteId, ...RouteId[]];

/** Ids made by the app: letters, digits, dash and underscore. */
const ID = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const count = (max: number) => z.number().int().min(0).max(max);

/** A live class has six digits; a study class has six letters and digits without 0, O, 1 or I. */
export const CLASS_CODE = /^([0-9]{6}|[A-HJ-NP-Z2-9]{6})$/;

/** One remembered action, by its label ("navigate", "reader.next_block"). Never its text. */
export const HISTORY_LABEL = /^[A-Za-z]{1,20}(\.[a-z_]{1,24})?$/;

export const BRAIN_CONTEXT_SCHEMA = z
  .object({
    page: z.enum(ROUTE_IDS),
    document: z.object({ id: ID, blockIndex: count(CONTEXT_LIMITS.blockIndex), charOffset: count(CONTEXT_LIMITS.charOffset), kind: z.enum(DOCUMENT_KINDS) }).strict().optional(),
    diagram: z.object({ id: ID, layer: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).strict().optional(),
    scratchpad: z
      .object({ steps: count(CONTEXT_LIMITS.steps), lastIndex: count(CONTEXT_LIMITS.steps) })
      .strict()
      .refine((s) => s.lastIndex <= s.steps, { message: "lastIndex is past the last step" })
      .optional(),
    playground: z.object({ graphId: ID, nodes: count(CONTEXT_LIMITS.nodes), selectedNodeId: ID.optional() }).strict().optional(),
    classroom: z.object({ code: z.string().regex(CLASS_CODE), role: z.enum(["student", "teacher"]) }).strict().optional(),
    history: z.array(z.string().regex(HISTORY_LABEL)).max(HISTORY_LIMIT),
  })
  .strict();

export type BrainContext = z.infer<typeof BRAIN_CONTEXT_SCHEMA>;

/** A fresh context on a page, with nothing open. */
export function initialContext(page: RouteId = "home"): BrainContext {
  return { page, history: [] };
}

/** A context from an untrusted source (the browser), or null when it is not one. */
export function parseBrainContext(value: unknown): BrainContext | null {
  const parsed = BRAIN_CONTEXT_SCHEMA.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** What can happen in a session. Each event changes the context in one known way. */
export type BrainEvent =
  | { type: "navigate"; page: RouteId }
  | { type: "open_document"; id: string; kind: DocumentKind; /** For pages beside the reader; the context does not keep it. */ title?: string }
  | { type: "read_position"; blockIndex: number; charOffset: number }
  | { type: "close_document" }
  | { type: "enter_diagram"; id: string; layer?: Layer }
  | { type: "set_layer"; layer: Layer }
  | { type: "leave_diagram" }
  | { type: "scratchpad"; steps: number; lastIndex?: number }
  | { type: "close_scratchpad" }
  | { type: "open_playground"; graphId: string; nodes?: number }
  | { type: "playground_changed"; nodes: number; selectedNodeId?: string | null }
  | { type: "close_playground" }
  | { type: "join_class"; code: string; role: "student" | "teacher" }
  | { type: "leave_class" }
  | { type: "acted"; label: string };

const clamp = (n: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0);
const isId = (s: string) => ID.safeParse(s).success;

/** Removes one optional part of the context without leaving the key behind. */
function without<K extends "document" | "diagram" | "scratchpad" | "playground" | "classroom">(ctx: BrainContext, key: K): BrainContext {
  const next = { ...ctx };
  delete next[key];
  return next;
}

/**
 * The next context after one event. Pure: the context given is never changed. An event that does
 * not fit (a reading position with no document, an id that is not an id) leaves the context as it was.
 *
 * Leaving a page closes what lives on that page (the diagram and the playground). The document, the
 * scratchpad and the class stay, so "resume reading" and "read my steps" work from any page.
 */
export function applyEvent(ctx: BrainContext, event: BrainEvent): BrainContext {
  switch (event.type) {
    case "navigate": {
      if (!ROUTE_IDS.includes(event.page) || event.page === ctx.page) return ctx;
      return { ...without(without(ctx, "diagram"), "playground"), page: event.page };
    }
    case "open_document": {
      if (!isId(event.id) || !DOCUMENT_KINDS.includes(event.kind)) return ctx;
      // The same document again keeps its place.
      if (ctx.document?.id === event.id && ctx.document.kind === event.kind) return ctx;
      return { ...ctx, document: { id: event.id, blockIndex: 0, charOffset: 0, kind: event.kind } };
    }
    case "read_position":
      if (!ctx.document) return ctx;
      return { ...ctx, document: { ...ctx.document, blockIndex: clamp(event.blockIndex, CONTEXT_LIMITS.blockIndex), charOffset: clamp(event.charOffset, CONTEXT_LIMITS.charOffset) } };
    case "close_document":
      return ctx.document ? without(ctx, "document") : ctx;
    case "enter_diagram":
      if (!isId(event.id)) return ctx;
      return { ...ctx, diagram: { id: event.id, layer: event.layer && LAYERS.includes(event.layer) ? event.layer : 1 } };
    case "set_layer":
      if (!ctx.diagram || !LAYERS.includes(event.layer)) return ctx;
      return { ...ctx, diagram: { ...ctx.diagram, layer: event.layer } };
    case "leave_diagram":
      return ctx.diagram ? without(ctx, "diagram") : ctx;
    case "scratchpad": {
      const steps = clamp(event.steps, CONTEXT_LIMITS.steps);
      const lastIndex = Math.min(steps, event.lastIndex === undefined ? steps : clamp(event.lastIndex, CONTEXT_LIMITS.steps));
      return { ...ctx, scratchpad: { steps, lastIndex } };
    }
    case "close_scratchpad":
      return ctx.scratchpad ? without(ctx, "scratchpad") : ctx;
    case "open_playground":
      if (!isId(event.graphId)) return ctx;
      return { ...ctx, playground: { graphId: event.graphId, nodes: clamp(event.nodes ?? 0, CONTEXT_LIMITS.nodes) } };
    case "playground_changed": {
      if (!ctx.playground) return ctx;
      const playground: NonNullable<BrainContext["playground"]> = { graphId: ctx.playground.graphId, nodes: clamp(event.nodes, CONTEXT_LIMITS.nodes) };
      // Undefined keeps the selection, null clears it.
      const selected = event.selectedNodeId === undefined ? ctx.playground.selectedNodeId : event.selectedNodeId;
      if (selected && isId(selected) && playground.nodes > 0) playground.selectedNodeId = selected;
      return { ...ctx, playground };
    }
    case "close_playground":
      return ctx.playground ? without(ctx, "playground") : ctx;
    case "join_class":
      if (!CLASS_CODE.test(event.code) || (event.role !== "student" && event.role !== "teacher")) return ctx;
      return { ...ctx, classroom: { code: event.code, role: event.role } };
    case "leave_class":
      return ctx.classroom ? without(ctx, "classroom") : ctx;
    case "acted":
      if (!HISTORY_LABEL.test(event.label)) return ctx;
      return { ...ctx, history: [...ctx.history, event.label].slice(-HISTORY_LIMIT) };
    default:
      return ctx;
  }
}
