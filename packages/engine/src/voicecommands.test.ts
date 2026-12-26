import { describe, expect, it } from "vitest";
import { confirmAction, isVoiceAction, normalizePhrase, parseVoiceCommand, VOICE_ROUTES } from "./voicecommands";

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

  it("opens the pages for saved lessons and for privacy", () => {
    for (const p of ["open offline", "go to the saved lessons", "offline page"]) expect(parseVoiceCommand(p), p).toEqual({ kind: "navigate", route: "offline" });
    for (const p of ["open privacy", "take me to the privacy page"]) expect(parseVoiceCommand(p), p).toEqual({ kind: "navigate", route: "privacy" });
  });

  it("takes only its own words for commands, not words of the language it is written in", () => {
    for (const p of ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__", "constructor kholo", "open constructor"]) expect(parseVoiceCommand(p), p).toBeNull();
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
    expect(parseVoiceCommand("open surfaces")).toEqual({ kind: "navigate", route: "surface" });
    expect(parseVoiceCommand("open textbook page")).toEqual({ kind: "navigate", route: "page" });
  });

  describe("curriculum lessons", () => {
    // A stand in for the curriculum's matcher, so the engine test does not depend on it.
    const lessons: Record<string, { id: string; title: string }> = {
      hyperbola: { id: "g11-math-hyperbola", title: "The hyperbola" },
      heap: { id: "g12-cs-heaps", title: "Heaps" },
    };
    const resolveTopic = (phrase: string) => Object.entries(lessons).find(([k]) => phrase.includes(k))?.[1] ?? null;

    it("opens a lesson from study phrases, open phrases and bare topic names", () => {
      const hyperbola = { kind: "openTopic", topic: "g11-math-hyperbola", title: "The hyperbola" };
      expect(parseVoiceCommand("I want to study grade 11 math hyperbola", { resolveTopic })).toEqual(hyperbola);
      expect(parseVoiceCommand("teach me about the hyperbola", { resolveTopic })).toEqual(hyperbola);
      expect(parseVoiceCommand("open the hyperbola lesson", { resolveTopic })).toEqual(hyperbola);
      expect(parseVoiceCommand("hyperbola", { resolveTopic })).toEqual(hyperbola);
      expect(parseVoiceCommand("lesson on a max heap", { resolveTopic })?.kind).toBe("openTopic");
    });

    it("keeps pages, commands and questions ahead of lessons", () => {
      expect(parseVoiceCommand("open the library", { resolveTopic })).toEqual({ kind: "navigate", route: "library" });
      expect(parseVoiceCommand("next point", { resolveTopic })?.kind).toBe("command");
      expect(parseVoiceCommand("what is a hyperbola", { resolveTopic })?.kind).toBe("askTutor");
      expect(parseVoiceCommand("study hyperbola")).toBeNull();
      expect(parseVoiceCommand("study photosynthesis", { resolveTopic })).toBeNull();
    });

    it("checks lesson actions against the curriculum", () => {
      const a = { kind: "openTopic", topic: "g11-math-hyperbola", title: "The hyperbola" };
      expect(isVoiceAction(a)).toBe(true);
      expect(isVoiceAction(a, (id) => id === "g11-math-hyperbola")).toBe(true);
      expect(isVoiceAction(a, () => false)).toBe(false);
      expect(isVoiceAction({ ...a, topic: "../admin" })).toBe(false);
      expect(isVoiceAction({ ...a, title: "" })).toBe(false);
      expect(confirmAction(a as never)).toBe("Opening the lesson: The hyperbola.");
    });
  });
});

describe("learn routes (F39, F47)", () => {
  it("opens the curriculum and the student's own class", () => {
    expect(parseVoiceCommand("go to learn")).toEqual({ kind: "navigate", route: "learn" });
    expect(parseVoiceCommand("open the curriculum")).toEqual({ kind: "navigate", route: "learn" });
    expect(parseVoiceCommand("open my class")).toEqual({ kind: "navigate", route: "myclass" });
    expect(parseVoiceCommand("open my tests")).toEqual({ kind: "navigate", route: "myclass" });
    expect(parseVoiceCommand("open the class")).toEqual({ kind: "navigate", route: "join" });
  });
});

describe("walk mode (F19)", () => {
  it("switches to walking trees, graphs and flowcharts", () => {
    expect(parseVoiceCommand("walk mode")).toEqual({ kind: "command", command: { type: "setMode", mode: "walk" } });
    expect(isVoiceAction({ kind: "command", command: { type: "setMode", mode: "walk" } })).toBe(true);
  });
});

describe("book route (F30)", () => {
  it("opens the textbook to audio book page", () => {
    expect(parseVoiceCommand("open the book")).toEqual({ kind: "navigate", route: "book" });
    expect(parseVoiceCommand("open pdf")).toEqual({ kind: "navigate", route: "book" });
  });
});

