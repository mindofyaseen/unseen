import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  VOICE_COMMAND_TYPES,
  parseVoiceCommand,
  type Command,
  type VoiceAction,
} from "@unseen/engine";
import { describeAction, runAction } from "./actions";

let pageTakes: (a: VoiceAction) => boolean | string;
const kept = new Map<string, string>();
beforeEach(() => {
  pageTakes = () => false;
  kept.clear();
  const storage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  // The page's side of the event: preventDefault when it took the action.
  vi.stubGlobal("dispatchEvent", (e: Event) => {
    if (e.type !== "unseen:voice") return true;
    const { detail } = e as CustomEvent<{ action: VoiceAction; say?: string }>;
    const done = pageTakes(detail.action);
    if (typeof done === "string") detail.say = done;
    return done === false;
  });
});
afterEach(() => vi.unstubAllGlobals());

const act = (phrase: string) => parseVoiceCommand(phrase)!;

describe("running an action", () => {
  it("offers it to the page first, which then answers for itself", () => {
    const go = vi.fn();
    pageTakes = (a) => a.kind === "command";
    expect(runAction(act("next point"), go)).toBe("");
    expect(runAction(act("open the library"), go)).toBe("Opening Diagram library.");
    expect(go).toHaveBeenCalledExactlyOnceWith("/library");
  });

  it("lets a page refuse in its own words", () => {
    const go = vi.fn();
    pageTakes = () => "Your test is still running.";
    expect(runAction(act("open the library"), go)).toBe(
      "Your test is still running.",
    );
    expect(go).not.toHaveBeenCalled();
  });

  it("leaves what needs a diagram undone when the page has none", () => {
    expect(runAction(act("where am I"), vi.fn())).toBeNull();
  });

  it("draws by ear and opens the diagram in Explore", () => {
    const go = vi.fn();
    expect(runAction(act("plot y equals x squared minus 4"), go)).toBeTruthy();
    expect(go).toHaveBeenCalledExactlyOnceWith("/explore?local=1");
    expect(kept.get("unseen.preview.doc")).toContain("x^2 - 4");
  });

  it("changes a setting once and says when it is already set", () => {
    expect(runAction(act("speak slower"), vi.fn())).toBe("Speaking slower.");
    expect(JSON.parse(kept.get("unseen.voice")!).speed).toBeLessThan(1);
    expect(runAction(act("mono"), vi.fn())).toMatch(/^Mono sound/);
    expect(runAction(act("mono"), vi.fn())).toMatch(
      /^That is already the setting/,
    );
  });

  it("gives the natural narrator back after Urdu, which has none", () => {
    runAction(act("speak urdu"), vi.fn());
    expect(JSON.parse(kept.get("unseen.voice")!)).toMatchObject({
      speechLanguage: "ur",
      narrator: "system",
    });
    runAction(act("speak english"), vi.fn());
    expect(JSON.parse(kept.get("unseen.voice")!)).toMatchObject({
      speechLanguage: "en",
      narrator: "natural",
    });
  });

  it("can name every command the voice list allows", () => {
    for (const type of VOICE_COMMAND_TYPES) {
      const command = (
        type === "move"
          ? { type, dx: 1 }
          : type === "setMode"
            ? { type, mode: "walk" }
            : { type }
      ) as Command;
      expect(describeAction({ kind: "command", command })).not.toBe("Done");
    }
    expect(describeAction(act("a little left"))).toBe("Move a little left");
  });
});
