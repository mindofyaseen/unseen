import "server-only";
import { z } from "zod";
import { TOPIC_ID, topicById } from "@unseen/curriculum";
import { docFromEquations, presetById } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { getJob } from "./ai/jobs";
import { query } from "./db";

/**
 * Diagrams the server can vouch for: a built-in example, a curriculum topic, a published library
 * diagram, a finished Photo to Tactile job, or a graph it rebuilds itself from equations. Paid features (Polly tours,
 * the AI Tutor) only work on these, never on a document a caller sends.
 */
export const DocSource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("preset"), id: z.string().min(1).max(64) }),
  z.object({ kind: z.literal("topic"), id: z.string().regex(TOPIC_ID) }),
  z.object({ kind: z.literal("library"), id: z.string().uuid() }),
  z.object({ kind: z.literal("job"), id: z.string().uuid() }),
  z.object({
    kind: z.literal("equation"),
    equations: z.array(z.string().min(1).max(200)).min(1).max(4),
    xRange: z.tuple([z.number().finite(), z.number().finite()]).optional(),
    yRange: z.tuple([z.number().finite(), z.number().finite()]).optional(),
  }),
]);
export type DocSource = z.infer<typeof DocSource>;

/** Load a trusted document. `title` is set when the stored title must not be spoken (equations). */
export async function loadTrustedDoc(source: DocSource): Promise<{ doc: TactileDoc; title?: string } | null> {
  switch (source.kind) {
    case "preset": {
      const preset = presetById(source.id);
      return preset ? { doc: preset.doc } : null;
    }
    case "topic": {
      const topic = topicById(source.id);
      return topic ? { doc: topic.doc } : null;
    }
    case "library": {
      const { rows } = await query<{ doc: unknown }>(`select doc from public.diagrams where id = $1 and status = 'published'`, [source.id]);
      const parsed = parseTactileDoc(rows[0]?.doc);
      return parsed.ok ? { doc: parsed.doc } : null;
    }
    case "job": {
      const job = await getJob(source.id);
      const parsed = parseTactileDoc(job?.status === "done" ? job.doc : null);
      return parsed.ok ? { doc: parsed.doc } : null;
    }
    case "equation": {
      // Rebuilt here from the math alone; a caller supplied title is never used.
      const result = docFromEquations({ equations: source.equations, xRange: source.xRange, yRange: source.yRange });
      return result.ok ? { doc: result.doc, title: "Your graph" } : null;
    }
  }
}
