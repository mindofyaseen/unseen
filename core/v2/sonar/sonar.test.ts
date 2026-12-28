import { TACTILE_SCHEMA_ID, parseTactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { describe, expect, it } from "vitest";
import { compileScene } from "../sceneGraph";
import { announceLayer, layerHint, layerView } from "../layers/layers";
import { calculusMusic, chordHz } from "../calculus/music";
import { compileProsody, PAUSE, toPlainText, toSsml, translateParts, depthPitchHz } from "../prosody/prosody";
import { describeEchoes, sonarEchoes } from "./sonar";

const doc = (elements: TactileDocInput["elements"]) => {
  const r = parseTactileDoc({ schema: TACTILE_SCHEMA_ID, id: "t", meta: { title: "T", subject: "math.functions" }, space: { dimensions: 2, x: { min: -5, max: 5 }, y: { min: -5, max: 5 }, grid: { major: 1 } }, elements });
  if (!r.ok) throw new Error("bad doc");
  return r.doc;
};

describe("sonar ping (1.5)", () => {
  it("answers sooner, louder and on the right side for what is closer", () => {
    const d = doc([{ id: "f", type: "function", expr: "x - 3" }]);
    const echoes = sonarEchoes(d, [0, 0]);
    expect(echoes.length).toBeGreaterThan(0);
    for (let i = 1; i < echoes.length; i++) expect(echoes[i]!.delayMs).toBeGreaterThanOrEqual(echoes[i - 1]!.delayMs);
    const curve = echoes.find((e) => e.kind === "curve")!;
    expect(curve.pan).toBeGreaterThan(0);
    expect(curve.rise).toBeLessThan(0);
    expect(echoes.some((e) => e.kind === "keypoint" && Math.abs(e.at[0] - 3) < 0.05)).toBe(true);
  });

  it("says in words what the echoes mean, and says when nothing is near", () => {
    const d = doc([{ id: "f", type: "function", expr: "4.9" }]);
    expect(describeEchoes(sonarEchoes(d, [-4.9, -4.9]))).toMatch(/Nothing nearby/);
    expect(describeEchoes(sonarEchoes(d, [0, 4]), { f: "the line" })).toMatch(/^the line, up/);
  });
});

describe("three layer explorer (1.2)", () => {
  it("adds key points on layer 2 and labels on layer 3, and says so", () => {
    const scene = compileScene(doc([{ id: "f", type: "function", expr: "x^2 - 1" }, { id: "t", type: "label", at: [1, 1], text: "curve" }]));
    expect(layerView(scene, 1)).toMatchObject({ keyPoints: false, grid: false, labels: false });
    expect(layerView(scene, 2)).toMatchObject({ keyPoints: true, grid: false });
    expect(layerView(scene, 3).count.labels).toBe(1);
    expect(announceLayer(scene, 1)).toBe("Layer 1: the shape only. 1 shape.");
    expect(announceLayer(scene, 2)).toMatch(/key points/);
    expect(announceLayer(scene, 3, "ur")).toMatch(/^پرت 3/);
    // One shape is شکل, not the plural.
    expect(announceLayer(scene, 1, "ur")).toBe("پرت 1، 1 شکل۔");
    // The next step for a newcomer: 2 on layer 1, then L for key points.
    expect(layerHint(scene, 1)).toBe("Press 2 to add the key points.");
    expect(layerHint(scene, 2)).toMatch(/^Press L for the next key point\./);
    expect(layerHint(scene, 2, "ur")).toMatch(/L/);
    expect(layerHint(scene, 2)).toContain("its lowest or highest point");
  });
});

describe("prosody compiler (1.4)", () => {
  it("reads a formula with MathCAT's three pauses", () => {
    const parts = compileProsody("y = (x^2 + 1)/(x - 2)");
    expect(toPlainText(parts)).toBe("y, equals, the fraction, x squared, plus 1, over x, minus 2, end fraction");
    expect(parts.map((p) => p.pauseMs).filter(Boolean).every((ms) => Object.values(PAUSE).includes(ms as 200))).toBe(true);
    expect(parts[0]!.pauseMs).toBe(PAUSE.long);
    expect(parts.find((p) => p.text === "x")!.depth).toBe(1);
  });

  it("says simple things simply", () => {
    expect(toPlainText(compileProsody("2x + 3"))).toBe("2 x, plus 3");
    expect(toPlainText(compileProsody("sqrt(x)"))).toBe("the square root of x");
    expect(toPlainText(compileProsody("x^n"))).toBe("x to the power of n");
  });

  it("gives Polly breaks and rate, never pitch", () => {
    const ssml = toSsml(compileProsody("x^2 = 4"), 90);
    expect(ssml).toContain('<break time="800ms"/>');
    expect(ssml).toContain('rate="90%"');
    expect(ssml).not.toContain("pitch");
    expect(depthPitchHz(1)).toBeGreaterThan(depthPitchHz(0));
  });

  it("speaks Urdu with the app's own words and keeps the pauses", () => {
    const en = compileProsody("x^2 + 1 = 0");
    const ur = translateParts(en, "ur");
    expect(ur.map((p) => p.pauseMs)).toEqual(en.map((p) => p.pauseMs));
    expect(ur.some((p) => p.text.includes("جمع"))).toBe(true);
    expect(ur.some((p) => p.text.includes("برابر"))).toBe(true);
  });

  it("refuses two equals signs and a broken formula", () => {
    expect(() => compileProsody("x = y = 2")).toThrow();
    expect(() => compileProsody("x +* 2")).toThrow();
  });
});

describe("calculus music (1.6)", () => {
  const space = { dimensions: 2 as const, x: { min: -5, max: 5 }, y: { min: -5, max: 5 } };
  it("plays major above zero, minor below, and beats at every quarter", () => {
    const ev = calculusMusic((x) => x, -4, 4, space);
    const chords = ev.filter((e) => e.kind === "chord");
    expect(chords[0]!.kind === "chord" && chords[0]!.quality).toBe("minor");
    expect(chords.at(-1)!.kind === "chord" && chords.at(-1)!.quality).toBe("major");
    expect(ev.filter((e) => e.kind === "beat")).toHaveLength(5);
  });

  it("plays faster where the curve is steeper", () => {
    const flat = calculusMusic(() => 1, -4, 4, space).filter((e) => e.kind === "chord").length;
    const steep = calculusMusic((x) => 3 * x, -1.5, 1.5, space).filter((e) => e.kind === "chord").length;
    expect(steep).toBeGreaterThan(flat);
  });

  it("marks where the curve is missing, and grows the pad with the area", () => {
    const ev = calculusMusic((x) => Math.sqrt(x), -4, 4, space);
    expect(ev.some((e) => e.kind === "gap")).toBe(true);
    const pads = ev.filter((e) => e.kind === "pad").map((e) => (e.kind === "pad" ? e.level : 0));
    expect(pads.at(-1)).toBe(1);
    expect(chordHz(200, "major")).toEqual([200, 250, 300]);
  });
});
