import {
  DEFAULT_SOUND_PROFILE,
  buildReplay,
  docFromEquations,
  presets,
} from "@unseen/engine";
import type { TactileDoc, Task } from "@unseen/tactile-schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LabEngine, type StartOptions } from "./engine";

const task: Task = { kind: "free", prompt: "Explore" };

async function open(doc: TactileDoc, o: Partial<StartOptions> = {}) {
  const engine = new LabEngine({ polite: null, assertive: null }, false);
  await engine.start(doc, {
    profile: DEFAULT_SOUND_PROFILE,
    style: "precise",
    voice: false,
    haptics: false,
    ...o,
  });
  return engine;
}

describe("starting the Lab", () => {
  // The Lab listens on the window for Stop all sound.
  beforeEach(() => {
    const page = new EventTarget();
    vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
    vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("begins where the point was left, also at a junction", async () => {
    const elsewhere: string[] = [];
    for (const { doc } of presets())
      for (const el of doc.elements) {
        if (el.type !== "node") continue;
        const engine = await open(doc, { at: el.at });
        const { mode, elementId } = engine.state;
        if (mode === "walk" && elementId !== el.id)
          elsewhere.push(`${doc.id}: left at ${el.id}, began at ${elementId}`);
        engine.dispose();
      }
    expect(elsewhere).toEqual([]);
  });

  it("gives the teacher a replay from the values and the place the student began with", async () => {
    for (const { doc } of presets()) {
      const params = Object.fromEntries(doc.params.map((p) => [p.id, p.max]));
      const { x, y } = doc.space;
      const before = await open(doc, { params });
      before.run({
        type: "moveTo",
        x: x.min + 0.7 * (x.max - x.min),
        y: y.min + 0.8 * (y.max - y.min),
      });
      const at = before.state.at;
      before.dispose();

      const engine = await open(doc, { params, at, task });
      const { answer, actions } = engine.homework!.submit();
      engine.dispose();
      const replay = buildReplay(doc, task, actions);
      expect(replay.at(-1)!.cursor, doc.id).toEqual(answer.cursor);
    }
  });

  it("can hand in from a place where the curve has no value", async () => {
    const made = docFromEquations({ equations: ["1/x"], xRange: [-5, 5] });
    if (!made.ok) throw new Error(made.error);
    const engine = await open(made.doc, { at: [0, Number.NaN], task });
    const { actions } = engine.homework!.submit();
    engine.dispose();
    expect(JSON.stringify(actions)).not.toContain("null");
  });
});
