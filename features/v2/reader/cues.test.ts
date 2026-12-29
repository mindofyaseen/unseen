import { describe, expect, it } from "vitest";
import { SCORE_NOTES } from "@/core/v2/cloud";
import { STEP_CUES } from "./ConductorPanel";

describe("Conductor step cues", () => {
  it("are short, soft waves on the calm pentatonic notes", () => {
    for (const [step, cue] of Object.entries(STEP_CUES)) {
      expect(["sine", "triangle"], step).toContain(cue.wave);
      expect(cue.noteMs, step).toBeLessThanOrEqual(120);
      for (const hz of cue.notes) expect(SCORE_NOTES.some((n) => Math.abs(n - hz) < 0.5), `${step} ${hz}`).toBe(true);
    }
  });
});
