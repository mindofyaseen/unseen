import { z } from "zod";
import { requireTeacher } from "@/server/auth";
import { LIMITS, enforce } from "@/server/guard";
import { createAssignment } from "@/server/homework";
import { DOC_BODY, json, readJson, route } from "@/server/http";
import { Title } from "@/server/shapes";

const Body = z.object({
  title: Title,
  doc: z.unknown(),
  task: z.object({
    kind: z.enum([
      "move_landmark",
      "mark_points",
      "set_params",
      "connect",
      "free",
    ]),
    prompt: z.string().trim().min(1).max(1000),
    target: z.record(z.string(), z.unknown()).optional(),
  }),
  dueAt: z.iso.datetime().optional(),
});

/** A teacher creates a homework assignment. The server validates the diagram and the task and issues the code. */
export const POST = route("assignments.create", async (request) => {
  const user = await requireTeacher(request);
  const body = await readJson(request, Body, { maxBytes: DOC_BODY });
  await enforce(`user:${user.id}`, LIMITS.assignment);
  return json(await createAssignment(user.id, body), 201);
});
