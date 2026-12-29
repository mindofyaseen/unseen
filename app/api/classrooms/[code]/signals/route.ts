import { z } from "zod";
import { StudentFix } from "@/core/v2/cloud/drill";
import { requireUser } from "@/server/auth";
import { openClass, signal, signalsSince, submitFix } from "@/server/classroom";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { StudentName, classCode } from "@/server/shapes";

type Context = RouteContext<"/api/classrooms/[code]/signals">;

const Body = z.discriminatedUnion("kind", [
  z.object({ name: StudentName, kind: z.enum(["found", "help", "left"]) }),
  /** Outage drill: a fix for the class's open drill. */
  z.object({ name: StudentName, kind: z.literal("fix"), ...StudentFix.shape }),
]);

/** A student tells the teacher "I found it", "I need help", "I am leaving" or "here is my fix". */
export const POST = route("signals.send", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  const body = await readJson(request, Body);
  const room = await openClass(request, code);
  if (body.kind === "fix") await submitFix(room, body.name, { drillId: body.drillId, fix: body.fix });
  else await signal(room, body.name, body.kind);
  return json({ ok: true }, 201);
});

/** The teacher's polling fallback: signals after ?after=<id>. */
export const GET = route("signals.read", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  const user = await requireUser(request);
  await enforce(`user:${user.id}`, LIMITS.classChange);
  const after = Number(new URL(request.url).searchParams.get("after"));
  const signals = await signalsSince(user.id, code, Number.isSafeInteger(after) && after > 0 ? after : 0);
  return json({ signals });
});
