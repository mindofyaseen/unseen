import { describe, expect, it } from "vitest";
import { DEFAULT_SONIFY } from "./sonify";
import { DEFAULT_SOUND_PROFILE, applySoundChange, cleanSoundProfile, describeSoundProfile, sonifyFor, sweepSeconds } from "./soundprofile";
import { confirmAction, isVoiceAction, parseVoiceCommand } from "./voicecommands";

describe("personal sound profile", () => {
  it("the default profile sounds exactly as before", () => {
    expect(sonifyFor(DEFAULT_SOUND_PROFILE)).toEqual(DEFAULT_SONIFY);
    expect(sweepSeconds(2.5, DEFAULT_SOUND_PROFILE)).toBe(2.5);
  });

  it("maps pitch, range, stereo and speed", () => {
    expect(sonifyFor({ pitch: "low", range: "narrow", stereo: "mono", sweep: "slow" })).toEqual({ lowHz: 117, highHz: 233, panWidth: 0 });
    expect(sonifyFor({ pitch: "high", range: "wide", stereo: "gentle", sweep: "fast" })).toEqual({ lowHz: 233, highHz: 1867, panWidth: 0.5 });
    expect(sweepSeconds(2.5, { ...DEFAULT_SOUND_PROFILE, sweep: "slow" })).toBe(4);
  });

  it("cleans stored values and steps changes within bounds", () => {
    expect(cleanSoundProfile({ pitch: "loud", stereo: "mono", extra: 1 })).toEqual({ ...DEFAULT_SOUND_PROFILE, stereo: "mono" });
    expect(cleanSoundProfile(null)).toEqual(DEFAULT_SOUND_PROFILE);
    const low = applySoundChange(DEFAULT_SOUND_PROFILE, "lowerPitch");
    expect(low.pitch).toBe("low");
    expect(applySoundChange(low, "lowerPitch")).toEqual(low);
    expect(applySoundChange({ ...low, stereo: "mono" }, "resetSound")).toEqual(DEFAULT_SOUND_PROFILE);
    expect(describeSoundProfile({ ...DEFAULT_SOUND_PROFILE, stereo: "mono" })).toContain("say where am I");
  });

  it("is a checked voice action", () => {
    const cases: [string, string][] = [
      ["lower the pitch", "lowerPitch"],
      ["the sound is too high", "lowerPitch"],
      ["make the pitch higher", "higherPitch"],
      ["wider range", "widerRange"],
      ["switch to mono", "mono"],
      ["I can only hear with one ear", "mono"],
      ["stereo please", "stereo"],
      ["play the curves slower", "slowerSweep"],
      ["faster curves", "fasterSweep"],
      ["reset the sound", "resetSound"],
    ];
    for (const [phrase, change] of cases) {
      const a = parseVoiceCommand(phrase);
      expect(a, phrase).toEqual({ kind: "setSound", change });
      expect(isVoiceAction(a)).toBe(true);
    }
    expect(confirmAction({ kind: "setSound", change: "mono" })).toMatch(/^Mono sound/);
    expect(isVoiceAction({ kind: "setSound", change: "louder" })).toBe(false);
    expect(parseVoiceCommand("speak slower")).toEqual({ kind: "setVoice", change: "slower" });
  });
});
