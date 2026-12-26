import { docFromEquations, verifyTactileDoc } from "@unseen/engine";
import { z } from "zod";
import { ApiError } from "@/server/errors";
import { json, readJson, route } from "@/server/http";
import { Equations } from "@/server/sources";

const Body = Equations.extend({
  title: z.string().max(200).optional(),
  locale: z.string().min(2).max(10).optional(),
});

/** Equation to Tactile (F06). Deterministic, no AI, no database: safe to call freely. */
export const POST = route("diagrams.fromEquation", async (request) => {
  const result = docFromEquations(await readJson(request, Body));
  if (!result.ok) throw new ApiError(422, "invalid_equation", { body: { message: result.error } });
  return json({ doc: result.doc, verification: verifyTactileDoc(result.doc) });
});
