/**
 * Cloud coach: a three rung hint ladder. Rung 1 names the problem, rung 2 the kind of part and
 * rung 3 the part itself. The coach climbs one rung at a time and only when asked.
 */

export const HINT_RUNGS = [1, 2, 3] as const;
export type HintRung = (typeof HINT_RUNGS)[number];

/** The hint on this rung of a mission or challenge ladder. */
export function hintFor(missionOrChallengeHints: [string, string, string], rung: HintRung): string {
  return missionOrChallengeHints[rung - 1]!;
}
