import { z } from "zod";
import { docFromEquations, verifyTactileDoc } from "@unseen/engine";

export const dynamic = "force-dynamic";

const Body = z.object({
  equations: z.array(z.string().min(1).max(200)).min(1).max(4),
  title: z.string().max(200).optional(),
  xRange: z.tuple([z.number().finite(), z.number().finite()]).optional(),
  yRange: z.tuple([z.number().finite(), z.number().finite()]).optional(),
  locale: z.string().min(2).max(10).optional(),
});

/** Equation to Tactile (F06). Deterministic, no AI, no database: safe to call freely. */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid_body" }, { status: 400 });
  const result = docFromEquations(parsed.data);
  if (!result.ok) return Response.json({ error: "invalid_equation", message: result.error }, { status: 422 });
  return Response.json({ doc: result.doc, verification: verifyTactileDoc(result.doc) }, { headers: { "cache-control": "no-store" } });
}
