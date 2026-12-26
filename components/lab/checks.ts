import type { TactileDoc } from "@unseen/tactile-schema";

export type Check = TactileDoc["meta"]["verification"]["status"];

/**
 * Who has checked a diagram, in the same words wherever one is listed or opened. A teacher's check is
 * never confused with an automatic one.
 */
export const CHECK_WORDS: Record<Check, string> = {
  teacher_verified: "Teacher checked",
  ai_verified: "Checked automatically, not by a teacher",
  draft: "Not checked yet",
};

/**
 * The diagram with the check we can vouch for. The library keeps a teacher's check beside the document,
 * so an opened diagram takes its row's; a diagram that arrives in a link says nothing we can trust.
 */
export const withCheck = (doc: TactileDoc, status: Check): TactileDoc => ({
  ...doc,
  meta: { ...doc.meta, verification: { ...doc.meta.verification, status } },
});
