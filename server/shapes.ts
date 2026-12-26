import "server-only";
import { HOMEWORK_LIMITS, SPEECH_LANGUAGES, STYLES, verifyTactileDoc, type SpeechLanguage, type StyleId } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { z } from "zod";
import { isClassCode } from "@/lib/classroomProtocol";
import { isLetterCode } from "./codes";
import { ApiError, found } from "./errors";

/** Request shapes that more than one route reads. In zod 4 a number is always finite. */

export const Point = z.tuple([z.number(), z.number()]);
export const Params = z.record(z.string().max(32), z.number());

/** What a student marked, moved and connected, as the engine grades it (homework, practice and tests). */
export const Answer = z.object({
  cursor: Point,
  marks: z.array(Point).max(HOMEWORK_LIMITS.marks),
  params: Params,
  edges: z.array(z.tuple([z.string().max(64), z.string().max(64)])).max(HOMEWORK_LIMITS.edges),
});

/** The conversation so far with the tutor or the assistant. */
export const History = z
  .array(z.object({ role: z.enum(["student", "tutor"]), text: z.string().min(1).max(600) }))
  .max(6)
  .default([]);
export const Cursor = Point.nullable().default(null);

const ids = <T extends string>(list: readonly { id: T }[]) => list.map((x) => x.id) as [T, ...T[]];

/** The student's spoken language (ADR-061). */
export const Language = z.enum(ids<SpeechLanguage>(SPEECH_LANGUAGES));

/** Speak with this natural voice (ADR-021). An unknown voice or style becomes the default one. */
export const Voice = z.object({
  voice: z.string().max(32),
  style: z.enum(ids<StyleId>(STYLES)).optional().catch(undefined),
  speed: z.number().min(0.5).max(2).optional(),
});

export const Title = z.string().trim().min(1).max(200);
/** The name of a study class or a test. */
export const ClassTitle = z.string().trim().min(1).max(120);
/** Rename a study class or a test, or close it. */
export const TitleOrOpen = z.object({ title: ClassTitle.optional(), open: z.boolean().optional() }).refine((c) => c.title !== undefined || c.open !== undefined);
export const StudentName = z.string().trim().min(1).max(80);

/** A diagram from a browser: checked against the schema and by the engine before anything stores it. */
export function checkedDoc(input: unknown): TactileDoc {
  const parsed = parseTactileDoc(input);
  if (!parsed.ok) throw new ApiError(400, "invalid_doc");
  const { doc } = parsed;
  if (verifyTactileDoc(doc).summary.fail > 0) throw new ApiError(400, "doc_fails_verification");
  // Whoever knows the key of an uploaded photo can have it read again, so it never travels with a diagram.
  if (doc.meta.source) delete doc.meta.source.imageKey;
  return doc;
}

/* Values from the address. One that cannot exist is answered like one that does not: 404. */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const Uuid = z.string().regex(UUID);
export const uuid = (raw: string) => found(UUID.test(raw) && raw.toLowerCase());
/** The six digits of a live class. */
export const classCode = (raw: string) => found(isClassCode(raw) && raw);
/** The six letters of a homework or a study class, in any case. */
export const letterCode = (raw: string) => found(isLetterCode(raw.toUpperCase()) && raw.toUpperCase());
