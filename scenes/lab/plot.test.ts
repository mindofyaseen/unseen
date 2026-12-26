import { Explorer, presetById, presets } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import {
  beside,
  brailleText,
  compareKeyPoints,
  curvePath,
  curvesOf,
  gapOf,
  padFor,
  restingPoint,
  runsInRange,
  engineAt,
  keyPointAt,
  keyPointName,
  modesOf,
  namesKeyPoints,
  placePoint,
  plotOf,
  revealHint,
  searchOn,
  ringReach,
  touchCommand,
  turnOf,
} from "./plot";

const space = {
  dimensions: 2 as const,
  x: { min: -3, max: 3 },
  y: { min: -5, max: 5 },
};

describe("the Lab's diagram rules, the same for every diagram", () => {
  it("draws it where the engine says inside the range", () => {
    expect(placePoint(space, [1, -4])).toEqual({ kind: "on", at: [1, -4] });
  });
  it("says above or below at the edge instead of a dot off the line", () => {
    expect(placePoint(space, [2.5, 18])).toEqual({
      kind: "edge",
      x: 2.5,
      side: "above",
    });
    expect(placePoint(space, [-2, -9])).toEqual({
      kind: "edge",
      x: -2,
      side: "below",
    });
  });
  it("draws nothing where the curve has no value", () => {
    expect(placePoint(space, [1, Number.NaN])).toEqual({ kind: "none" });
    expect(placePoint(space, null)).toEqual({ kind: "none" });
  });
  it("starts every preset on a value the engine gives, with its key points", () => {
    for (const { doc } of presets()) {
      const params = Object.fromEntries(doc.params.map((p) => [p.id, p.value]));
      const { start, landmarks } = engineAt(doc, params);
      if (start) expect(start.every(Number.isFinite)).toBe(true);
      for (const l of landmarks) expect(l.at.every(Number.isFinite)).toBe(true);
    }
  });
  it("follows the values: key points move when a value changes", () => {
    const wave = presets().find((p) => p.doc.params.length > 0)!.doc;
    const p = wave.params[0]!;
    const a = engineAt(wave, { [p.id]: p.min }).landmarks;
    const b = engineAt(wave, { [p.id]: p.max }).landmarks;
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });
  it("sends wider rings for lower notes", () => {
    expect(ringReach(1)).toBeGreaterThan(ringReach(0));
  });

  it("draws every preset's lines and axes inside its own view, without the page's fixed key points", () => {
    for (const { doc } of presets()) {
      const plot = plotOf(doc);
      expect(plot.lines.length).toBeGreaterThan(0);
      const [vx, vy, vw, vh] = plot.view;
      for (const { at } of engineAt(doc, {}).landmarks) {
        const [px, py] = plot.toPage(at);
        expect(px).toBeGreaterThanOrEqual(vx);
        expect(py).toBeGreaterThanOrEqual(vy);
        expect(px).toBeLessThanOrEqual(vx + vw);
        expect(py).toBeLessThanOrEqual(vy + vh);
      }
    }
  });
  it("maps a finger to x, and to y only in free mode", () => {
    expect(touchCommand(space, "trace", 0.5, 0.2)).toEqual({
      type: "moveTo",
      x: 0,
    });
    expect(touchCommand(space, "free", 1, 0)).toEqual({
      type: "moveTo",
      x: 3,
      y: 5,
    });
  });
  it("offers trace only with a curve and walk only with nodes", () => {
    for (const { doc } of presets()) {
      const modes = modesOf(doc);
      expect(modes).toContain("free");
      expect(modes.includes("trace")).toBe(
        doc.elements.some((e) => e.type === "function"),
      );
    }
  });
  it("says where the point and the extremes are on the Braille line", () => {
    expect(brailleText({ label: "curve", ys: [3, 0, 5], cursor: 0 }, 2)).toBe(
      "curve, 2 cells. The point is in cell 1. Lowest in cell 2, highest in cell 2.",
    );
  });

  it("names every key point kind and gives a reveal hint for any challenge", () => {
    for (const { doc } of presets())
      for (const l of doc.landmarks) expect(keyPointName(l.kind)).toBeTruthy();
  });

  it("names key points only where the engine announces them", () => {
    expect(namesKeyPoints()).toBe(true);
    expect(namesKeyPoints({ kind: "free" })).toBe(true);
    for (const kind of [
      "move_landmark",
      "mark_points",
      "set_params",
      "connect",
    ])
      expect(namesKeyPoints({ kind })).toBe(false);
    const top = { kind: "vertex" as const, at: [1, 4] as const };
    const flight = [
      [0, 0],
      [1, 4],
      [2, 0],
    ] as const;
    expect(turnOf(top, flight)).toBe("max");
    expect(
      turnOf({ ...top, at: [1, -4] }, [
        [0, 0],
        [1, -4],
        [2, 0],
      ]),
    ).toBe("min");
    expect(turnOf({ kind: "root", at: [0, 0] }, flight)).toBe("root");
    expect(revealHint("min", [1.5, 0], [2, -1], false)).toBe(
      "Your guess was 0.5 to the left of the lowest point. Next time, listen for where the pitch stops falling and starts to rise.",
    );
    // The plot's label says the same number, and a guess that found the point gets no advice on how to.
    expect(gapOf([1.5, 0], [2, -1])).toBe(0.5);
    expect(revealHint("min", [2.001, -1], [2, -1], true)).toBe(
      "Your guess was on the lowest point. Next, try another challenge.",
    );
    expect(revealHint("max", [2.03, 4], [2, 4], true)).toBe(
      "Your guess was 0.03 to the right of the highest point. Next, try another challenge.",
    );
  });
  it("reads a search along the curves: in the order it was made, each part once", () => {
    const waves = presetById("fixture-sine-cosine")!.doc;
    const sine = (x: number) => [x, Math.sin(x)] as [number, number];
    const cosine = (x: number) => [x, Math.cos(x)] as [number, number];
    // Along the sine to 2, back to 1, over to the cosine and on to 1.5.
    const { order, parts } = searchOn(waves, [
      sine(0),
      sine(2),
      sine(1),
      cosine(1),
      cosine(1.5),
    ]);
    const ends = (line: readonly (readonly [number, number])[]) => [
      line[0]![0],
      line.at(-1)![0],
    ];
    expect(order.map(ends)).toEqual([
      [0, 1],
      [1, 1.5],
    ]);
    expect(Math.max(...order[0]!.map(([x]) => x))).toBe(2);
    expect(parts.map(ends)).toEqual([
      [0, 2],
      [1, 1.5],
    ]);
    // A jump follows the curve instead of cutting across the plot.
    for (const [x, y] of parts[0]!) expect(y).toBeCloseTo(Math.sin(x));
    expect(searchOn(waves, [sine(1)])).toEqual({ order: [], parts: [] });
  });
  it("moves a line beside itself, always on its upper side", () => {
    expect(
      beside(
        [
          [0, 5],
          [10, 5],
        ],
        2,
      ),
    ).toEqual([
      [0, 3],
      [10, 3],
    ]);
    const down = beside(
      [
        [0, 0],
        [3, 4],
      ],
      5,
    );
    expect(down[0]).toEqual([4, -3]);
  });
  it("draws the focused curve with the current values, inside the range", () => {
    const wave = presets().find(
      (p) =>
        p.doc.params.length > 0 &&
        p.doc.elements.some((e) => e.type === "function"),
    )!.doc;
    const fn = wave.elements.find((e) => e.type === "function")!;
    const runs = curvePath(wave, {}, fn.id);
    expect(runs.flat().length).toBeGreaterThan(10);
    for (const [, y] of runs.flat())
      expect(y).toBeLessThanOrEqual(wave.space.y.max);
  });

  it("finds the key point the point is on", () => {
    const pts = [{ at: [0, -4] as [number, number], kind: "vertex" as const }];
    expect(keyPointAt(pts, [0.01, -4], space)?.kind).toBe("vertex");
    expect(keyPointAt(pts, [1, -3], space)).toBeNull();
  });

  it("names a key point exactly as far away as the sound does, on axes of any range", () => {
    const differ: string[] = [];
    for (const { doc } of presets()) {
      const { x, y } = doc.space;
      const wide = Math.SQRT2 * (x.max - x.min);
      const high = Math.SQRT2 * (y.max - y.min);
      const points = engineAt(doc, {}).landmarks;
      const e = new Explorer(doc, { mode: "free" });
      let heard = false;
      e.on("cue", (c) => (heard ||= c.kind === "landmark"));
      for (const { at } of points)
        for (const share of [-0.012, -0.008, 0.008, 0.012])
          for (const to of [
            [at[0] + share * wide, at[1]],
            [at[0], at[1] + share * high],
          ] as [number, number][]) {
            if (to[0] < x.min || to[0] > x.max) continue;
            if (placePoint(doc.space, to).kind !== "on") continue;
            // From the far corner straight to it.
            e.command({
              type: "moveTo",
              x: at[0] > (x.min + x.max) / 2 ? x.min : x.max,
              y: at[1] > (y.min + y.max) / 2 ? y.min : y.max,
            });
            heard = false;
            e.command({ type: "moveTo", x: to[0], y: to[1] });
            if (heard !== !!keyPointAt(points, to, doc.space))
              differ.push(
                `${doc.id} at ${to}: ${heard ? "sound" : "plot"} only`,
              );
          }
    }
    expect(differ).toEqual([]);
  });

  it("splits a path where it leaves the plotted range, never drawing along the edge", () => {
    const runs = runsInRange(
      [
        [-3, 9],
        [-2, 4],
        [-1, 1],
        [0, 0],
        [1, 1],
        [2, 8],
        [3, Number.NaN],
        [4, 2],
        [5, 3],
      ],
      space,
    );
    expect(runs).toEqual([
      [
        [-2, 4],
        [-1, 1],
        [0, 0],
        [1, 1],
      ],
    ]);
  });

  it("gives every mode a pad whose buttons the engine acts on", () => {
    for (const { doc } of presets()) {
      for (const mode of modesOf(doc)) {
        const pad = padFor(mode, { curves: 2, keyPoints: true });
        expect(pad.reduce((n, b) => n + b.span, 0) % 6).toBe(0);
        if (mode === "walk")
          expect(
            pad.some(
              (b) => b.command.type === "walk" && b.command.step === "follow",
            ),
          ).toBe(true);
        else expect(pad.map((b) => b.label)).toContain("Left");
      }
    }
    expect(
      padFor("trace", { curves: 1, keyPoints: false }).map((b) => b.label),
    ).toEqual(["Left", "Where am I", "Right"]);
  });
  it("starts each preset in the engine's own mode, one the diagram offers", () => {
    for (const { doc } of presets())
      expect(modesOf(doc)).toContain(engineAt(doc, {}).mode);
  });
  it("rests the point on the plot for every preset", () => {
    for (const { doc } of presets()) {
      const params = Object.fromEntries(doc.params.map((p) => [p.id, p.value]));
      const at = restingPoint(doc, params);
      if (at && doc.elements.some((e) => e.type === "function"))
        expect(placePoint(doc.space, at).kind).toBe("on");
    }
  });

  it("every pad button, on every preset and mode, moves the point or says what it did", () => {
    const silent: string[] = [];
    for (const { doc } of presets()) {
      for (const mode of modesOf(doc)) {
        const e = new Explorer(doc);
        if (e.currentMode !== mode) e.command({ type: "setMode", mode });
        let spoke = 0;
        e.on("speech", () => spoke++);
        e.command({
          type: "moveTo",
          x: (doc.space.x.min + doc.space.x.max) / 2,
          y: (doc.space.y.min + doc.space.y.max) / 2,
        });
        for (const b of padFor(mode, {
          curves: curvesOf(doc),
          keyPoints: true,
        })) {
          const before = e.position;
          const said = spoke;
          e.command(b.command);
          const moved =
            before[0] !== e.position[0] || before[1] !== e.position[1];
          if (!moved && spoke === said)
            silent.push(`${doc.id} ${mode} ${b.label}`);
        }
        e.dispose();
      }
    }
    expect(silent).toEqual([]);
  });
});

describe("compareKeyPoints", () => {
  const space = {
    dimensions: 2 as const,
    x: { min: -5, max: 5 },
    y: { min: -5, max: 7 },
  };
  it("pairs the lowest point before and after a shift and orders turning points first", () => {
    const before = [
      { at: [-2, 0] as [number, number], kind: "root" as const },
      { at: [0, -4] as [number, number], kind: "min" as const },
      { at: [2, 0] as [number, number], kind: "root" as const },
    ];
    const after = [
      { at: [-1, 0] as [number, number], kind: "root" as const },
      { at: [0, -1] as [number, number], kind: "min" as const },
      { at: [1, 0] as [number, number], kind: "root" as const },
    ];
    const c = compareKeyPoints(before, after, space);
    expect(c[0]).toMatchObject({
      kind: "min",
      from: [0, -4],
      to: [0, -1],
      dx: 0,
      dy: 3,
    });
    expect(c.filter((k) => k.kind === "root")).toHaveLength(2);
  });
  it("reports a move along a short axis beside a long one", () => {
    const uneven = {
      dimensions: 2 as const,
      x: { min: 0, max: 0.2 },
      y: { min: 0, max: 900 },
    };
    const at = (x: number) => [
      { at: [x, 450] as [number, number], kind: "max" as const },
    ];
    expect(compareKeyPoints(at(0.1), at(0.1005), uneven)).toHaveLength(1);
  });
  it("leaves out key points that did not move and unmatched ones", () => {
    const same = [
      { at: [0, 1] as [number, number], kind: "intercept" as const },
    ];
    expect(compareKeyPoints(same, same, space)).toEqual([]);
    expect(compareKeyPoints(same, [], space)).toEqual([]);
  });
});
