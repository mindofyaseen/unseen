import { hasBackend } from "@/server/db";
import { assignmentByCode, isCode } from "@/server/homework";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

/** A student opens an assignment by its six character code. The answer key is never sent. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code.toUpperCase();
  if (!isCode(code)) return json({ error: "not_found" }, 404);
  try {
    const a = await assignmentByCode(code);
    if (!a) return json({ error: "not_found" }, 404);
    return json({ title: a.title, doc: a.doc, task: a.task, open: a.open, dueAt: a.dueAt });
  } catch (error) {
    console.error(JSON.stringify({ msg: "read assignment failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
