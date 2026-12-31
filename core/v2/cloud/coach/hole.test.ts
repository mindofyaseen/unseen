import { describe, expect, it } from "vitest";
import { CONCEPT_LABEL, catalog } from "../catalog";
import { roleOf } from "../curriculum";
import { MISSIONS } from "./missions";
import { holeOut, isRestored, missingWords } from "./hole";

describe("holes", () => {
  it.each(MISSIONS.map((m) => [m.id, m] as const))("%s: take out, then put back by role", (_id, m) => {
    const { half, removed } = holeOut(m.plan, m.holes);
    expect(removed.map((n) => roleOf(n))).toEqual(m.holes);
    expect(isRestored(half, m.plan, m.holes)).toBe(false);
    const gone = new Set(removed.map((n) => n.id));
    // Put the parts back under new ids, so the check must go by role.
    const rename = (id: string) => (gone.has(id) ? `new-${id}` : id);
    const back = {
      ...half,
      nodes: [...half.nodes, ...removed.map((n) => ({ ...n, id: rename(n.id) }))],
      edges: [...half.edges, ...m.plan.edges.filter((e) => gone.has(e.from) || gone.has(e.to)).map((e) => ({ from: rename(e.from), to: rename(e.to) }))],
    };
    expect(isRestored(back, m.plan, m.holes)).toBe(true);
  });
  it("is not restored when a link is missing", () => {
    const m = MISSIONS[0]!;
    const { half, removed } = holeOut(m.plan, m.holes);
    const back = { ...half, nodes: [...half.nodes, ...removed] };
    expect(isRestored(back, m.plan, m.holes)).toBe(false);
  });
  it("describes missing parts by job, never by name", () => {
    for (const m of MISSIONS) {
      const { removed } = holeOut(m.plan, m.holes);
      const said = missingWords(removed);
      expect(said).toHaveLength(removed.length);
      removed.forEach((n, i) => {
        const s = catalog.byId(n.service!)!;
        const text = said[i]!.toLowerCase();
        const word = (w: string) => new RegExp(`\b${w.toLowerCase()}\b`);
        expect(text).not.toMatch(word(s.name));
        expect(text).not.toMatch(word(CONCEPT_LABEL[s.concept].replace(/^an? /, "")));
      });
    }
  });
});
