import { z } from "zod";
import { requireUser } from "@/server/auth";
import { changeClassroom, deleteClassroom, readClass } from "@/server/classroom";
import { LIMITS, enforce } from "@/server/guard";
import { DOC_BODY, json, readJson, route } from "@/server/http";
import { Params, Title, classCode } from "@/server/shapes";

type Context = RouteContext<"/api/classrooms/[code]">;

/** The current state of an open class. Students poll this when the realtime socket is down. */
export const GET = route("classrooms.read", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  return json({ snapshot: await readClass(request, code) });
});

const Change = z
  .object({
    params: Params.optional(),
    doc: z.unknown().optional(),
    title: Title.optional(),
    message: z.string().trim().min(1).max(200).optional(),
    end: z.literal(true).optional(),
  })
  .refine((c) => Object.values(c).some((v) => v !== undefined), "empty change");

/**
 * The class's teacher changes it: move parameters, swap the diagram, speak a message or end the class.
 * Server-Timing shows where the time goes (sign-in, write, publish) in browser dev tools.
 */
export const PATCH = route("classrooms.change", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  const started = performance.now();
  const laps: string[] = [];
  const lap = (name: string) => laps.push(`${name};dur=${Math.round(performance.now() - started)}`);
  const user = await requireUser(request);
  lap("auth");
  const change = await readJson(request, Change, { maxBytes: DOC_BODY });
  await enforce(`user:${user.id}`, LIMITS.classChange);
  const snapshot = await changeClassroom(user.id, code, change, lap);
  return json({ snapshot }, 200, { "server-timing": laps.join(", ") });
});

/** Privacy (ADR-023): the class's teacher ends it and deletes it with every student signal. */
export const DELETE = route("classrooms.delete", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  const user = await requireUser(request);
  await enforce(`user:${user.id}`, LIMITS.privacyRequest);
  return json({ deleted: await deleteClassroom(user.id, code) });
});
