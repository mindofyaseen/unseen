import { describe, expect, it, vi } from "vitest";
import { SOUND_CHANGES, VOICE_CHANGES, VOICE_COMMAND_TYPES, VOICE_ROUTES } from "@unseen/engine";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn() }));
const guardInput = vi.fn(async (text: string, ...rest: unknown[]) => ({ intervened: false, blocked: false, text, reasons: [], rest }));
vi.mock("./guardrail", () => ({ guardInput }));
const converse = vi.fn();
vi.mock("./converse", () => ({ converseWithFallback: converse }));

const { chooseIntent, toAction, voiceChain, VOICE_SYSTEM } = await import("./voiceintent");

describe("voice intent", () => {
  it("builds whitelisted actions from the model's ids", () => {
    expect(toAction({ kind: "command", command_type: "move", direction: "left", size: "small" })).toEqual({ kind: "command", command: { type: "move", dx: -1, scale: "fine" } });
    expect(toAction({ kind: "command", command_type: "nextLandmark" })).toEqual({ kind: "command", command: { type: "nextLandmark" } });
    expect(toAction({ kind: "navigate", route: "library" })).toEqual({ kind: "navigate", route: "library" });
    expect(toAction({ kind: "playTour" })).toEqual({ kind: "playTour" });
    expect(toAction({ kind: "openTopic", topic: "g11-math-hyperbola" })).toEqual({ kind: "openTopic", topic: "g11-math-hyperbola", title: "The hyperbola x^2/4 - y^2/9 = 1" });
    expect(toAction({ kind: "askTutor", question: " why is it lowest here " })).toEqual({ kind: "askTutor", question: "why is it lowest here" });
  });

  it("refuses anything outside the whitelist", () => {
    expect(toAction({ kind: "none" })).toBeNull();
    expect(toAction({ kind: "navigate", route: "https://evil.example" })).toBeNull();
    expect(toAction({ kind: "command", command_type: "setParam" })).toBeNull();
    expect(toAction({ kind: "command", command_type: "move" })).toBeNull();
    expect(toAction({ kind: "command", command_type: "setMode", mode: "god" })).toBeNull();
    expect(toAction({ kind: "askTutor", question: "" })).toBeNull();
    expect(toAction({ kind: "run_script" })).toBeNull();
    expect(toAction({ kind: "openTopic", topic: "g99-math-made-up" })).toBeNull();
    expect(toAction({ kind: "openTopic" })).toBeNull();
    expect(toAction(undefined)).toBeNull();
  });
});

describe("what the model may choose", () => {
  it("is everything the engine can do, in the prompt and in the tool", async () => {
    converse.mockResolvedValue({ response: {}, costMicros: 3 });
    expect(await chooseIntent("x".repeat(400), Date.now() + 5_000)).toEqual({ action: null, outcome: "none", costMicros: 3 });
    const request = converse.mock.calls[0]![0].build("m");
    const { properties } = request.toolConfig.tools[0].toolSpec.inputSchema.json;
    expect(properties.command_type.enum).toEqual(expect.arrayContaining([...VOICE_COMMAND_TYPES]));
    expect(properties.voice_change.enum.toSorted()).toEqual([...VOICE_CHANGES].toSorted());
    expect(properties.sound_change.enum.toSorted()).toEqual([...SOUND_CHANGES].toSorted());
    expect(properties.mode.enum).toEqual(["trace", "free", "walk"]);
    for (const id of [...VOICE_COMMAND_TYPES, ...VOICE_CHANGES, ...SOUND_CHANGES, ...VOICE_ROUTES.map((r) => r.id)]) expect(VOICE_SYSTEM, id).toContain(id);
  });

  it("includes walk mode and a language", () => {
    expect(toAction({ kind: "command", command_type: "setMode", mode: "walk" })).toEqual({ kind: "command", command: { type: "setMode", mode: "walk" } });
    expect(toAction({ kind: "setVoice", voice_change: "urdu" })).toEqual({ kind: "setVoice", change: "urdu" });
  });

  it("gets the whole phrase the route takes, and has a second model", async () => {
    converse.mockClear().mockResolvedValue({ response: {}, costMicros: 0 });
    const deadline = Date.now() + 5_000;
    await chooseIntent("y".repeat(300), deadline);
    expect(guardInput.mock.lastCall!.slice(0, 3)).toEqual(["y".repeat(300), "voice_input", { deadline }]);
    expect(converse.mock.calls[0]![0].deadline).toBe(deadline);
    expect(voiceChain().length).toBeGreaterThan(1);
  });
});
