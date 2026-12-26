import { afterEach, describe, expect, it, vi } from "vitest";
import { SamplePlayer, languageSample, type Sample } from "./samples";

const HELLO = "Hello, I will be your guide.";

/** A player whose sounds are written down; each one ends when the test says so. */
function listen() {
  const log: string[] = [];
  const shown: (Sample | null)[] = [];
  const ends: ((ok: boolean) => void)[] = [];
  const sound = (entry: string) => {
    log.push(entry);
    return new Promise<boolean>((end) => ends.push(end));
  };
  const player = new SamplePlayer({
    play: (url) => sound(`play ${url}`),
    speak: (text, lang) => sound(`speak ${lang} ${text}`),
    silence: () => void log.push("silence"),
    show: (sample) => void shown.push(sample),
  });
  return {
    player,
    log,
    shown,
    now: () => shown.at(-1),
    end: async (ok = true) => {
      ends.shift()!(ok);
      for (let i = 0; i < 4; i++) await Promise.resolve();
    },
  };
}
const answers = (text: string, audioUrl: string | null) => async () => ({
  text,
  audioUrl,
});
const settle = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};

describe("trying a natural voice", () => {
  it("can be stopped from the first moment, and shows the sentence while it plays", async () => {
    const l = listen();
    void l.player.natural("Amy", "Amy", answers(HELLO, "/amy.mp3"));
    expect(l.now()).toMatchObject({
      at: "Amy",
      phase: "getting",
      status: { kind: "pending", label: "Getting a sample of Amy" },
    });
    await settle();
    expect(l.log).toEqual(["play /amy.mp3"]);
    expect(l.now()).toMatchObject({
      at: "Amy",
      phase: "playing",
      text: HELLO,
      status: { kind: "idle" },
    });
    await l.end();
    expect(l.now()).toBeNull();
  });

  it("stopped, is not a sample that could not play", async () => {
    const l = listen();
    void l.player.natural("Amy", "Amy", answers(HELLO, "/amy.mp3"));
    await settle();
    l.player.stop();
    expect(l.now()).toBeNull();
    await l.end(false);
    expect(l.now()).toBeNull();
  });

  it("stopped on its way, never plays", async () => {
    const l = listen();
    void l.player.natural("Amy", "Amy", answers(HELLO, "/amy.mp3"));
    l.player.stop();
    await settle();
    expect(l.log).toEqual(["silence"]);
    expect(l.now()).toBeNull();
  });

  it("gives way to the next voice", async () => {
    const l = listen();
    void l.player.natural("Amy", "Amy", answers(HELLO, "/amy.mp3"));
    await settle();
    void l.player.natural("Brian", "Brian", answers(HELLO, "/brian.mp3"));
    await l.end(false);
    await settle();
    expect(l.log).toEqual(["play /amy.mp3", "silence", "play /brian.mp3"]);
    expect(l.now()).toMatchObject({ at: "Brian", phase: "playing" });
  });

  it("says when it could not play", async () => {
    const l = listen();
    void l.player.natural("Amy", "Amy", answers(HELLO, "/amy.mp3"));
    await settle();
    await l.end(false);
    expect(l.now()).toMatchObject({
      at: "Amy",
      phase: "over",
      status: { kind: "error" },
    });
  });

  it("is read in English by the device when it cannot be reached, and goes on saying so", async () => {
    const l = listen();
    void l.player.natural("Amy", "Amy", async () => null);
    await settle();
    expect(l.log).toHaveLength(1);
    expect(l.log[0]).toMatch(/^speak en-US Hello, I will be your guide\./);
    const said = { kind: "error", message: expect.stringMatching(/device/) };
    expect(l.now()).toMatchObject({ phase: "playing", status: said });
    await l.end();
    expect(l.now()).toMatchObject({ phase: "over", status: said });
  });
});

describe("trying the language", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is read in the chosen language, in its own letters", async () => {
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ lang: "hi-IN", name: "Hindi voice" }],
    });
    const sample = languageSample("hi");
    expect(sample).toMatchObject({ lang: "hi-IN", written: "hi", note: null });
    expect(sample.text).toMatch(/[\u0900-\u097f]/);
    const l = listen();
    void l.player.device("language", sample);
    expect(l.now()).toMatchObject({
      at: "language",
      phase: "playing",
      text: sample.text,
      written: "hi",
      status: { kind: "idle" },
    });
    await l.end();
    expect(l.now()).toBeNull();
  });

  it("shows the English that is really read when the device has no voice for it", async () => {
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ lang: "en-GB", name: "English voice" }],
    });
    const sample = languageSample("hi");
    expect(sample).toMatchObject({
      text: "Lowest point at 0, minus 4",
      lang: "en-US",
      written: "en",
      note: "This device has no Hindi voice, so it reads English. A screen reader gets the Hindi words.",
    });
    const l = listen();
    void l.player.device("language", sample);
    await l.end();
    expect(l.now()).toMatchObject({
      phase: "over",
      status: { kind: "empty", reason: sample.note },
    });
  });

  it("leaves no note about a language that is no longer chosen", async () => {
    vi.stubGlobal("speechSynthesis", { getVoices: () => [] });
    const l = listen();
    void l.player.device("language", languageSample("hi"));
    await l.end();
    l.player.stop();
    expect(l.now()).toBeNull();
    expect(l.log).toHaveLength(1);
  });

  it("needs no note in English", () => {
    expect(languageSample("en")).toMatchObject({ lang: "en-US", note: null });
  });
});
