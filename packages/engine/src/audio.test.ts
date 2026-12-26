import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioRenderer, loudnessBalance, quantizeToScale } from "./audio";

const PENTA = new Set([0, 2, 4, 7, 9]);
const pitchClass = (hz: number) => (((Math.round(69 + 12 * Math.log2(hz / 440)) % 12) + 12) % 12);

describe("quantizeToScale", () => {
  it("keeps scale notes and snaps others to the nearest pentatonic note", () => {
    expect(quantizeToScale(440)).toBeCloseTo(440); // A
    expect(quantizeToScale(261.63)).toBeCloseTo(261.63, 1); // C
    expect(pitchClass(quantizeToScale(466.16))).toBe(9); // A sharp goes to A
  });

  it("always lands on the scale and preserves order across the sonification range", () => {
    let prev = 0;
    for (let hz = 220; hz <= 880; hz *= 1.01) {
      const q = quantizeToScale(hz);
      expect(PENTA.has(pitchClass(q))).toBe(true);
      expect(Math.abs(Math.log2(q / hz))).toBeLessThan(2 / 12); // within two semitones
      expect(q).toBeGreaterThanOrEqual(prev); // up stays up
      prev = q;
    }
  });
});

describe("loudnessBalance", () => {
  it("is 1 at 220 Hz and lower for higher notes, never below 0.55", () => {
    expect(loudnessBalance(220)).toBe(1);
    expect(loudnessBalance(880)).toBeCloseTo(0.7);
    expect(loudnessBalance(10000)).toBe(0.55);
  });
});

describe("a path of tones", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A renderer without a browser: it lists the notes it would play. */
  function listener() {
    const audio = new AudioRenderer();
    const notes: number[] = [];
    audio.start = async () => {};
    audio.setTone = (t) => void notes.push(t.hz);
    return { audio, notes };
  }
  const path = (...hz: number[]) => hz.map((h) => ({ hz: h, pan: 0 }));

  it("tells how far along each note is, and stops at once when silenced", async () => {
    const { audio, notes } = listener();
    const along: number[] = [];
    await audio.playPath(path(1, 2, 3, 4, 5), 0.17, "sine", (a) => along.push(a));
    expect(notes).toEqual([1, 2, 3, 4, 5]);
    expect(along).toEqual([0, 0.25, 0.5, 0.75, 1]);

    notes.length = 0;
    await audio.playPath(path(1, 2, 3, 4, 5), 0.17, "sine", () => audio.silence());
    expect(notes).toEqual([1]);
  });

  it("stays silent when Stop came while the browser was still starting the sound", async () => {
    const { audio, notes } = listener();
    const waiting: (() => void)[] = [];
    audio.start = () => new Promise<void>((done) => void waiting.push(done));
    const playing = [audio.playPath(path(1, 2, 3), 0.1), audio.sweep(220, 880, 0, 0, 0.1)];
    audio.silence();
    for (const started of waiting) started();
    await Promise.all(playing);
    expect(notes).toEqual([]);
  });

  it("makes way for a newer path, and never ends it", async () => {
    const { audio, notes } = listener();
    await Promise.all([audio.playPath(path(1, 2, 3), 0.1), audio.playPath(path(8, 9), 0.07)]);
    expect(notes).toEqual([8, 9]);

    // The newer one starts while the older one holds its last note.
    notes.length = 0;
    let second: Promise<void> | undefined;
    await audio.playPath(path(1, 2), 0.07, "sine", (a) => {
      if (a === 1) second = Promise.resolve().then(() => audio.playPath(path(6, 7, 8), 0.1));
    });
    await second;
    expect(notes).toEqual([1, 2, 6, 7, 8]);
  });

  it("takes the time it was given when every timer is late", async () => {
    let clock = 0;
    vi.stubGlobal("performance", { now: () => clock });
    vi.stubGlobal("setTimeout", (fn: () => void, ms: number) => {
      clock += Math.max(0, ms) + 15;
      queueMicrotask(fn);
    });
    const { audio } = listener();
    await audio.playPath(path(...Array.from({ length: 60 }, (_, i) => i + 1)), 2);
    expect(clock).toBeGreaterThanOrEqual(2000);
    expect(clock).toBeLessThan(2050);
  });
});
