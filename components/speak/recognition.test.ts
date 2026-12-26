import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listen, listensFor, type Ending } from "./recognition";

/** A recogniser the test drives by hand, and the few page features listening uses. */
class Fake {
  static last: Fake;
  lang = "";
  onaudiostart: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    Fake.last = this;
  }
  start() {}
  stop() {
    this.onend?.();
  }
  abort() {
    this.onend?.();
  }
  hears(...guesses: string[]) {
    this.onresult?.({
      results: [guesses.map((transcript) => ({ transcript }))],
    });
  }
}

let focused = true;
let blur: (() => void) | null = null;
beforeEach(() => {
  focused = true;
  const target = {
    addEventListener: (t: string, f: () => void) => t === "blur" && (blur = f),
    removeEventListener: () => {},
  };
  vi.stubGlobal("SpeechRecognition", Fake);
  vi.stubGlobal("window", target);
  vi.stubGlobal("document", {
    ...target,
    visibilityState: "visible",
    hasFocus: () => focused,
  });
  vi.stubGlobal("dispatchEvent", () => true);
});
afterEach(() => vi.unstubAllGlobals());

const start = () => {
  const ended = vi.fn<(e: Ending) => void>();
  const live = vi.fn();
  const words = vi.fn();
  const session = listen({
    language: "en",
    onLive: live,
    onWords: words,
    onEnd: ended,
  })!;
  return { ended, live, words, session };
};

describe("listening", () => {
  it("is live only when the microphone is on, and gives every guess at the end", () => {
    const { ended, live, words, session } = start();
    expect(live).not.toHaveBeenCalled();
    Fake.last.onaudiostart!();
    expect(live).toHaveBeenCalledTimes(1);
    Fake.last.hears("next");
    Fake.last.hears("next point ", "text point");
    expect(words).toHaveBeenLastCalledWith("next point");
    session.stop();
    expect(ended).toHaveBeenCalledExactlyOnceWith({
      kind: "heard",
      guesses: ["next point", "text point"],
    });
  });

  it("names each way it can fail", () => {
    for (const [error, kind] of [
      ["not-allowed", "blocked"],
      ["service-not-allowed", "blocked"],
      ["audio-capture", "no-microphone"],
      ["network", "no-connection"],
      ["no-speech", "silent"],
    ]) {
      const { ended } = start();
      Fake.last.onerror!({ error: error! });
      Fake.last.onend!();
      expect(ended).toHaveBeenCalledExactlyOnceWith({ kind });
    }
  });

  it("forgets what it heard when the window loses focus, but waits through the permission question", () => {
    const { ended } = start();
    focused = false;
    blur!();
    expect(ended).not.toHaveBeenCalled();
    Fake.last.onaudiostart!();
    Fake.last.hears("open learn");
    blur!();
    expect(ended).toHaveBeenCalledExactlyOnceWith({ kind: "stopped" });
  });

  it("listens in one place at a time", () => {
    const first = start();
    const second = start();
    expect(first.ended).toHaveBeenCalledExactlyOnceWith({ kind: "stopped" });
    expect(second.ended).not.toHaveBeenCalled();
  });

  it("listens for Urdu when Urdu is spoken, and for English otherwise", () => {
    expect(listensFor("ur").bcp47).toBe("ur-PK");
    expect(listensFor("fr").bcp47).toBe("en-US");
  });
});
