import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn() }));

const { toAction } = await import("./voiceintent");

describe("voice intent", () => {
  it("builds whitelisted actions from the model's ids", () => {
    expect(toAction({ kind: "command", command_type: "move", direction: "left", size: "small" })).toEqual({ kind: "command", command: { type: "move", dx: -1, scale: "fine" } });
    expect(toAction({ kind: "command", command_type: "nextLandmark" })).toEqual({ kind: "command", command: { type: "nextLandmark" } });
    expect(toAction({ kind: "navigate", route: "library" })).toEqual({ kind: "navigate", route: "library" });
    expect(toAction({ kind: "playTour" })).toEqual({ kind: "playTour" });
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
    expect(toAction(undefined)).toBeNull();
  });
});
