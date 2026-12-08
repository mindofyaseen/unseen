import { describe, expect, it } from "vitest";
import { LANGUAGES, STYLES, findVoice, resolveVoice, ssmlFor, stylesFor } from "./voices";

describe("voice catalog", () => {
  it("has unique voices with both genders, several accents and at least one engine each", () => {
    const en = LANGUAGES.find((l) => l.code === "en")!;
    const ids = en.voices.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(en.voices.some((v) => v.gender === "female")).toBe(true);
    expect(en.voices.some((v) => v.gender === "male")).toBe(true);
    expect(new Set(en.voices.map((v) => v.accent)).size).toBeGreaterThanOrEqual(6);
    for (const v of en.voices) expect(v.engines.length).toBeGreaterThan(0);
  });

  it("offers the Polly news and chat styles only to voices that have them", () => {
    expect(stylesFor("Matthew").map((s) => s.id)).toContain("newsreader");
    expect(stylesFor("Ruth").map((s) => s.id)).not.toContain("newsreader");
    expect(stylesFor("Ruth").length).toBe(STYLES.length - 2);
  });
});

describe("resolveVoice", () => {
  it("prefers generative, uses neural for a Polly style or a neural only voice", () => {
    expect(resolveVoice({ voice: "Ruth", style: "calm" }).engine).toBe("generative");
    expect(resolveVoice({ voice: "Matthew", style: "newsreader" }).engine).toBe("neural");
    expect(resolveVoice({ voice: "Kevin" }).engine).toBe("neural");
  });
  it("repairs a stale or tampered choice", () => {
    const r = resolveVoice({ voice: "Evil", style: "newsreader" as never, speed: 99 });
    expect(r.voice.id).toBe("Ruth");
    expect(r.style.id).toBe("natural");
    expect(r.rate).toBeLessThanOrEqual(140);
    expect(resolveVoice({ voice: "Ruth", style: "newsreader" }).style.id).toBe("natural");
  });
  it("multiplies the style rate by the snapped speed", () => {
    expect(resolveVoice({ voice: "Ruth", style: "calm", speed: 0.92 }).rate).toBe(Math.round(88 * 0.9));
  });
});

describe("ssmlFor", () => {
  it("escapes text, adds sentence pauses and wraps a Polly style", () => {
    const calm = ssmlFor("x < 3 & y. Next one.", resolveVoice({ voice: "Ruth", style: "calm" }));
    expect(calm).toContain("x &lt; 3 &amp; y.");
    expect(calm).toContain('<break time="450ms"/>');
    expect(calm).not.toContain("pitch");
    const news = ssmlFor("Hello.", resolveVoice({ voice: "Joanna", style: "newsreader" }));
    expect(news.startsWith('<speak><amazon:domain name="news">')).toBe(true);
  });
  it("finds voices that also speak Hindi for later Urdu work", () => {
    expect(findVoice("Kajal")?.alsoSpeaks).toContain("hi-IN");
  });
});
