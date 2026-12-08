import { describe, expect, it } from "vitest";
import { isVoiceAction, normalizePhrase, parseVoiceCommand, VOICE_ROUTES } from "./voicecommands";

describe("voice commands", () => {
  it("normalizes polite and wake words", () => {
    expect(normalizePhrase("Hey Unseen, please go LEFT!")).toBe("go left");
    expect(normalizePhrase("Where am I, thanks.")).toBe("where am i");
  });

  it("maps movement with step sizes", () => {
    expect(parseVoiceCommand("left")).toEqual({ kind: "command", command: { type: "move", dx: -1, scale: "normal" } });
    expect(parseVoiceCommand("a little right")).toEqual({ kind: "command", command: { type: "move", dx: 1, scale: "fine" } });
    expect(parseVoiceCommand("move left a lot")).toEqual({ kind: "command", command: { type: "move", dx: -1, scale: "coarse" } });
  });

  it("maps explorer commands and app actions", () => {
    expect(parseVoiceCommand("Next point")).toEqual({ kind: "command", command: { type: "nextLandmark" } });
    expect(parseVoiceCommand("the previous key point")).toEqual({ kind: "command", command: { type: "prevLandmark" } });
    expect(parseVoiceCommand("next curve")).toEqual({ kind: "command", command: { type: "nextElement" } });
    expect(parseVoiceCommand("Where am I?")).toEqual({ kind: "command", command: { type: "whereAmI" } });
    expect(parseVoiceCommand("free mode")).toEqual({ kind: "command", command: { type: "setMode", mode: "free" } });
    expect(parseVoiceCommand("go to the start")).toEqual({ kind: "command", command: { type: "home" } });
    expect(parseVoiceCommand("lock my guess")).toEqual({ kind: "lock" });
    expect(parseVoiceCommand("play the tour")).toEqual({ kind: "playTour" });
    expect(parseVoiceCommand("start")).toEqual({ kind: "start" });
    expect(parseVoiceCommand("what can I say")).toEqual({ kind: "help" });
  });

  it("opens pages by name", () => {
    expect(parseVoiceCommand("open the challenge")).toEqual({ kind: "navigate", route: "challenge" });
    expect(parseVoiceCommand("take me to the library page")).toEqual({ kind: "navigate", route: "library" });
    expect(parseVoiceCommand("homework")).toEqual({ kind: "navigate", route: "homework" });
    expect(parseVoiceCommand("open the moon")).toBeNull();
  });

  it("sends questions to the tutor", () => {
    expect(parseVoiceCommand("Ask the tutor where is the lowest point")).toEqual({ kind: "askTutor", question: "where is the lowest point" });
    expect(parseVoiceCommand("What is the vertex of this parabola?")).toEqual({ kind: "askTutor", question: "What is the vertex of this parabola?" });
    expect(parseVoiceCommand("ask the tutor")).toBeNull();
  });

  it("returns null for unknown phrases", () => {
    expect(parseVoiceCommand("make me a sandwich")).toBeNull();
    expect(parseVoiceCommand("   ")).toBeNull();
  });

  it("checks untrusted actions against the whitelist", () => {
    expect(isVoiceAction({ kind: "navigate", route: "library" })).toBe(true);
    expect(isVoiceAction({ kind: "navigate", route: "https://evil.example" })).toBe(false);
    expect(isVoiceAction({ kind: "navigate", href: "/admin" })).toBe(false);
    expect(isVoiceAction({ kind: "command", command: { type: "setParam", id: "a", value: 9 } })).toBe(false);
    expect(isVoiceAction({ kind: "command", command: { type: "move", dx: 50 } })).toBe(false);
    expect(isVoiceAction({ kind: "command", command: { type: "move", dx: -1, scale: "fine" } })).toBe(true);
    expect(isVoiceAction({ kind: "lock", extra: "x" })).toBe(false);
    expect(isVoiceAction({ kind: "eval", code: "x" })).toBe(false);
    expect(isVoiceAction({ kind: "askTutor", question: "x".repeat(301) })).toBe(false);
    expect(VOICE_ROUTES.every((r) => r.href.startsWith("/"))).toBe(true);
  });
});
