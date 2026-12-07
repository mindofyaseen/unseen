import { describe, expect, it } from "vitest";
import { LandmarkKind } from "@unseen/tactile-schema";
import { SOUND_LIBRARY, soundDuration, soundForCue, soundForScore, type SoundId } from "./sounds";

describe("sound library", () => {
  it("gives every landmark kind its own sound", () => {
    const ids = LandmarkKind.options.map((k) => soundForCue("landmark", k));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has distinct, documented, short sounds", () => {
    const fingerprints = new Set<string>();
    for (const [id, spec] of Object.entries(SOUND_LIBRARY) as [SoundId, (typeof SOUND_LIBRARY)[SoundId]][]) {
      expect(spec.label.length, id).toBeGreaterThan(2);
      expect(spec.meaning.endsWith("."), id).toBe(true);
      expect(soundDuration(id), id).toBeLessThanOrEqual(2.1);
      fingerprints.add(JSON.stringify(spec.layers));
    }
    expect(fingerprints.size).toBe(Object.keys(SOUND_LIBRARY).length);
  });

  it("maps scores to feedback", () => {
    expect(soundForScore(95)).toBe("perfect");
    expect(soundForScore(70)).toBe("good");
    expect(soundForScore(10)).toBe("try-again");
  });

  it("keeps peak rising and valley falling", () => {
    const first = (id: SoundId) => SOUND_LIBRARY[id].layers[0]!;
    const last = (id: SoundId) => SOUND_LIBRARY[id].layers.at(-1)!;
    const hz = (l: { kind: string } & Record<string, unknown>) => l.hz as number;
    expect(hz(last("peak"))).toBeGreaterThan(hz(first("peak")));
    expect(hz(last("valley"))).toBeLessThan(hz(first("valley")));
  });
});
