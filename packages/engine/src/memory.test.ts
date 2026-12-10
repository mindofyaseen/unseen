import { describe, expect, it } from "vitest";
import { applyVoiceChange, DEFAULT_VOICE, findVoice } from "./voices";
import { cleanMemory, memoryIntent, rememberTopic, spokenList, EMPTY_MEMORY } from "./memory";
import { confirmAction, isVoiceAction, parseVoiceCommand } from "./voicecommands";

describe("assistant memory", () => {
  it("keeps the newest five lessons, newest first, without repeats", () => {
    let m = EMPTY_MEMORY;
    for (const t of ["topic-a", "topic-b", "topic-c", "topic-a", "topic-d", "topic-e", "topic-f"]) m = rememberTopic(m, t);
    expect(m.topics).toEqual(["topic-f", "topic-e", "topic-d", "topic-a", "topic-c"]);
    expect(rememberTopic(m, "Bad Id!").topics).toEqual(m.topics);
  });

  it("drops old or tampered data", () => {
    expect(cleanMemory(null)).toEqual({ topics: [] });
    expect(cleanMemory({ topics: "x" })).toEqual({ topics: [] });
    expect(cleanMemory({ topics: ["ok-topic", 4, "<script>", "ok-topic"] })).toEqual({ topics: ["ok-topic"] });
  });

  it("knows resume and recall phrases", () => {
    for (const p of ["continue where I left off", "Continue", "resume my lesson", "pick up where I left off", "go back to my last lesson", "please continue"]) expect(memoryIntent(p)).toBe("resume");
    for (const p of ["what was I studying", "what did I study last time", "my recent lessons"]) expect(memoryIntent(p)).toBe("recall");
    for (const p of ["continue the circuit", "what is the slope", "next point"]) expect(memoryIntent(p)).toBeNull();
  });

  it("lists without an Oxford comma", () => {
    expect(spokenList(["A"])).toBe("A");
    expect(spokenList(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("voice changes", () => {
  it("are understood by the grammar and pass the whitelist", () => {
    const cases: Record<string, string> = {
      "speak slower": "slower",
      "slow down": "slower",
      "you are talking too fast": "slower",
      "a bit faster please": "faster",
      "speed up": "faster",
      "normal speed": "normalSpeed",
      "use a male voice": "male",
      "can you use a woman voice": "female",
      "female voice": "female",
    };
    for (const [phrase, change] of Object.entries(cases)) {
      const a = parseVoiceCommand(phrase);
      expect(a, phrase).toEqual({ kind: "setVoice", change });
      expect(isVoiceAction(a)).toBe(true);
      expect(confirmAction(a!)).not.toBe("");
    }
    expect(isVoiceAction({ kind: "setVoice", change: "louder" })).toBe(false);
    expect(isVoiceAction({ kind: "setVoice", change: "male", extra: 1 })).toBe(false);
  });

  it("step the speed and stop at the ends", () => {
    expect(applyVoiceChange(DEFAULT_VOICE, "slower").speed).toBe(0.9);
    expect(applyVoiceChange({ ...DEFAULT_VOICE, speed: 0.8 }, "slower").speed).toBe(0.8);
    expect(applyVoiceChange({ ...DEFAULT_VOICE, speed: 1.15 }, "faster").speed).toBe(1.3);
    expect(applyVoiceChange({ ...DEFAULT_VOICE, speed: 1.3 }, "normalSpeed").speed).toBe(1);
  });

  it("switch gender in the same accent and keep a supported style", () => {
    const male = applyVoiceChange({ ...DEFAULT_VOICE, style: "calm" }, "male");
    expect(findVoice(male.voice)).toMatchObject({ gender: "male", accent: "en-US", age: "adult" });
    expect(male.style).toBe("calm");
    const kajal = { language: "en", voice: "Kajal", style: "natural" as const, speed: 1 };
    expect(findVoice(applyVoiceChange(kajal, "male").voice)).toMatchObject({ gender: "male", accent: "en-IN" });
    expect(applyVoiceChange(DEFAULT_VOICE, "female")).toEqual(DEFAULT_VOICE);
  });
});
