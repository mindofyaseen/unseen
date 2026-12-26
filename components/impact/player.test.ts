import { describe, expect, it } from "vitest";
import type { Series } from "./chart";
import { ChartPlayer, type Hearing } from "./player";

const series: Series = {
  kind: "days",
  name: "Events each day",
  unit: ["event", "events"],
  group: ["day", "days"],
  none: "No events in these days.",
  points: [
    { label: "Dec 1", value: 0 },
    { label: "Dec 2", value: null },
    { label: "Dec 3", value: 14 },
  ],
};
const INTRO =
  "Events each day. 3 days in order. The lowest note is 0, the highest is 14. An unavailable day has its own sound.";

/** A player whose words, sounds and steps are written down in order; `step` lets the next note come. */
function listen({ sounds = true } = {}) {
  const log: string[] = [];
  const shown: (Hearing | null)[] = [];
  const waiting: (() => void)[] = [];
  const hold = () => new Promise<void>((done) => waiting.push(done));
  const player = new ChartPlayer({
    start: async () => {
      if (!sounds) throw new Error("no sound");
      log.push("start");
    },
    tell: (text) => (log.push(`tell ${text}`), hold()),
    say: (text) => void log.push(`say ${text}`),
    hush: () => void log.push("hush"),
    note: (t) => void log.push(`note ${Math.round(t.hz)}`),
    gap: () => void log.push("gap"),
    silence: () => void log.push("silence"),
    wait: hold,
    show: (h) => void shown.push(h),
  });
  const settle = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };
  return {
    player,
    log,
    shown,
    settle,
    step: async () => {
      waiting.shift()?.();
      await settle();
    },
  };
}

describe("hearing a chart", () => {
  it("says what is coming, and plays the first note only after that", async () => {
    const l = listen();
    void l.player.hear("days", series);
    await l.settle();
    expect(l.log).toEqual(["start", `tell ${INTRO}`]);
    expect(l.shown.at(-1)).toEqual({ chart: "days", phase: "told", at: null });
    await l.step();
    expect(l.log.at(-1)).toBe("note 220");
    expect(l.shown.at(-1)).toEqual({ chart: "days", phase: "playing", at: 0 });
  });

  it("plays a missing value as a gap with its own sound, never as a note", async () => {
    const l = listen();
    void l.player.hear("days", series);
    await l.settle();
    await l.step();
    await l.step();
    expect(l.log.at(-1)).toBe("gap");
    await l.step();
    expect(l.log.at(-1)).toBe("note 880");
  });

  it("keeps the last value marked at the end and says that it ended", async () => {
    const l = listen();
    void l.player.hear("days", series);
    await l.settle();
    for (let i = 0; i < 4; i++) await l.step();
    expect(l.shown.at(-1)).toEqual({ chart: "days", phase: "rest", at: 2 });
    expect(l.log.slice(-2)).toEqual([
      "silence",
      "say End of the chart. Dec 3: 14 events.",
    ]);
  });

  it("stops at once, keeps the value marked and says where", async () => {
    const l = listen();
    void l.player.hear("days", series);
    await l.settle();
    await l.step();
    l.player.stop();
    expect(l.shown.at(-1)).toEqual({ chart: "days", phase: "rest", at: 0 });
    expect(l.log.slice(-3)).toEqual([
      "silence",
      "hush",
      "say Stopped at Dec 1: 0 events.",
    ]);
    await l.step();
    expect(l.log.at(-1)).toBe("say Stopped at Dec 1: 0 events.");
  });

  it("stopped before the first note, plays none and marks none", async () => {
    const l = listen();
    void l.player.hear("days", series);
    await l.settle();
    l.player.stop();
    await l.step();
    expect(l.log.some((x) => x.startsWith("note"))).toBe(false);
    expect(l.shown.at(-1)).toBeNull();
    expect(l.log.at(-1)).toBe("say Stopped.");
  });

  it("adds no words when all sound was stopped or a microphone starts", async () => {
    const l = listen();
    void l.player.hear("days", series);
    await l.settle();
    await l.step();
    l.player.stop("quietly");
    expect(l.log.some((x) => x.startsWith("say"))).toBe(false);
    expect(l.shown.at(-1)).toEqual({ chart: "days", phase: "rest", at: 0 });
  });

  it("has nothing to stop when nothing plays", () => {
    const l = listen();
    l.player.stop();
    expect(l.log).toEqual([]);
    expect(l.shown).toEqual([]);
  });

  it("lets a second chart replace the first without a word from it", async () => {
    const l = listen();
    void l.player.hear("days", series);
    await l.settle();
    await l.step();
    void l.player.hear("copies", series);
    await l.settle();
    expect(l.shown.at(-1)).toEqual({
      chart: "copies",
      phase: "told",
      at: null,
    });
    const notes = l.log.filter((x) => x.startsWith("note")).length;
    await l.step();
    expect(l.log.filter((x) => x.startsWith("note"))).toHaveLength(notes);
    await l.step();
    expect(l.shown.at(-1)).toEqual({
      chart: "copies",
      phase: "playing",
      at: 0,
    });
    expect(l.log.some((x) => x.startsWith("say"))).toBe(false);
  });

  it("says so when the browser cannot play sound, and tells no line that promises notes", async () => {
    const l = listen({ sounds: false });
    await l.player.hear("days", series);
    expect(l.log).toEqual([]);
    expect(l.shown.at(-1)).toEqual({
      chart: "days",
      phase: "silent",
      at: null,
    });
  });
});
