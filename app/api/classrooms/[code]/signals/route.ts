import { z } from "zod";
import { requireUser } from "@/server/auth";
import { openClass, signal, signalsSince } from "@/server/classroom";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { StudentName, classCode } from "@/server/shapes";

type Context = RouteContext<"/api/classrooms/[code]/signals">;

const Body = z.object({
  name: StudentName,
  kind: z.enum(["found", "help", "left"]),
});

/** A student tells the teacher "I found it", "I need help" or "I am leaving". */
export const POST = route("signals.send", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  const { name, kind } = await readJson(request, Body);
  await signal(await openClass(request, code), name, kind);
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
