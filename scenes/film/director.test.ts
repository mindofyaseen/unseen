import { brailleDots } from "@unseen/braille";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { MM_PER_UNIT, buildPlate, pointOnPlate } from "../relief/plate";
import { framing, type Rect } from "../stage/framing";
import {
  CHAPTERS,
  FIELD,
  FIELD_IDS,
  FOV,
  GRID,
  LIFT,
  TEACH_BORN,
  TRAVEL,
  W,
  onCard,
  cameraAt,
  chapterAt,
  classShowAt,
  curveY,
  drawnAt,
  fieldCenter,
  fieldPing,
  filmDoc,
  filmState,
  filmWaves,
  fitAt,
  groundAt,
  handAt,
  lampReachAt,
  lensAt,
  lightAt,
  pointAt,
  pointXAt,
  printAt,
  risenAt,
  teachArrival,
  worldAt,
  type Anchors,
  type CameraPose,
  type Vec3,
} from "./director";

const doc = filmDoc();
const plate = buildPlate(doc);
const anchors: Anchors = {
  onPlate: (at) => pointOnPlate(plate, doc, at),
  paperY: 0.2,
  ridge: 0.12,
};

describe("film director", () => {
  it("uses y = x^2 - 4 over x -3 to 3", () => {
    expect(doc.space.x).toMatchObject({ min: -3, max: 3 });
    expect(curveY(0)).toBe(-4);
  });

  it("takes the point down to the lowest place, one way, from wherever it is", () => {
    // From the left end on a first visit, from the right end after Play, from anywhere after a Stop.
    for (const held of [null, 3, 1.2, -1.2]) {
      const from = held ?? -3;
      expect(pointXAt(0, held)).toBeCloseTo(from, 4);
      let last = Math.abs(from);
      for (let p = 0.001; p <= 1; p += 0.001) {
        const now = Math.abs(pointXAt(p, held));
        expect(now, `from ${from} at ${p.toFixed(3)}`).toBeLessThanOrEqual(
          last,
        );
        last = now;
      }
      for (const p of [W.listen[1], 0.3, 0.5, 1])
        expect(pointXAt(p, held)).toBeCloseTo(0, 6);
    }
  });

  it("answers the very first scroll", () => {
    // A thumb's first flick on a phone is a tenth of the hero: the point is already on its way.
    expect(pointXAt(0.006)).toBeGreaterThan(-2.98);
    for (let p = 0.001; p < W.listen[1] - 0.002; p += 0.001)
      expect(pointXAt(p)).toBeGreaterThan(pointXAt(p - 0.001));
  });

  it("lets the light run on up the other arm while the point rests", () => {
    expect(risenAt(W.rise[0])).toBe(0);
    expect(risenAt(W.rise[1])).toBeCloseTo(3, 6);
    expect(W.rise[0]).toBeGreaterThan(W.listen[1]);
  });

  it("knows when the sound has drawn the line as far as any place", () => {
    for (const x of [-3, -2, -0.5])
      expect(pointXAt(drawnAt(x))).toBeCloseTo(x, 4);
    for (const x of [0.5, 1.5, 3])
      expect(risenAt(drawnAt(x))).toBeCloseTo(x, 4);
    let last = -1;
    for (let x = -3; x <= 3; x += 0.1) {
      expect(drawnAt(x)).toBeGreaterThanOrEqual(last);
      last = drawnAt(x);
    }
  });

  it("is a pure function of progress, so reverse scroll replays exactly", () => {
    expect(filmState(0.41, anchors)).toEqual(filmState(0.41, anchors));
    expect(filmState(-1, anchors).progress).toBe(0);
    expect(filmState(2, anchors).progress).toBe(1);
  });

  it("does one thing at a time in Make: the page, then the ridge, then the hand", () => {
    const heard = filmState(0.37, anchors);
    expect([heard.light, heard.solid]).toEqual([0, 0]);
    expect(heard.lift).toBeCloseTo(0.03, 6);
    const page = filmState(W.lift[0], anchors);
    expect([page.light, page.solid]).toEqual([1, 1]);
    expect(page.lift).toBeCloseTo(0.03, 6);
    const plate = filmState(W.lift[1], anchors);
    expect(plate.lift).toBe(1);
    expect(plate.hand.show).toBe(0);
  });

  it("lets the hand read the ridge from its left end down to the point, and rest there", () => {
    expect(handAt(W.hand[0])).toEqual({ x: -3, show: 1 });
    expect(handAt(W.hand[1]).x).toBeCloseTo(0, 6);
    expect(handAt(W.release[0])).toMatchObject({ show: 1 });
    expect(handAt(W.release[1]).show).toBe(0);
  });

  it("gives the vertex the strongest, widest ring", () => {
    const atVertex = filmWaves(W.listen[1] + 0.005, anchors);
    const atStart = filmWaves(0.03, anchors);
    const strongest = (ws: typeof atVertex) =>
      Math.max(...ws.map((w) => w.strength));
    const widest = (ws: typeof atVertex) => Math.max(...ws.map((w) => w.band));
    expect(strongest(atVertex)).toBeGreaterThan(strongest(atStart));
    expect(widest(atVertex)).toBeGreaterThan(widest(atStart));
    expect(filmWaves(0.5, anchors)).toHaveLength(0);
  });

  it("names the chapter for the rail", () => {
    expect(chapterAt(0)).toBe("listen");
    expect(chapterAt(0.3)).toBe("explore");
    expect(chapterAt(0.4)).toBe("make");
    expect(chapterAt(0.62)).toBe("learn");
    expect(chapterAt(0.9)).toBe("teach");
  });

  it("goes dark again after the plate", () => {
    expect(lightAt(W.hand[1])).toBe(1);
    expect(lightAt(W.release[1])).toBe(0);
  });

  it("sends the point out through the field, pinging each diagram in order before it arrives", () => {
    const pings = FIELD_IDS.map((_, k) => fieldPing(k, anchors));
    for (let k = 1; k < pings.length; k++)
      expect(pings[k]!).toBeGreaterThan(pings[k - 1]!);
    // Not before the camera has turned to the way ahead.
    expect(pings[0]!).toBeGreaterThan(W.turnAround[1]);
    expect(pings.at(-1)!).toBeLessThan(0.78);
    const [, z0] = fieldCenter(0);
    expect(pointAt(pings[0]!, anchors).pos[2]).toBeCloseTo(z0 - FIELD.lead, 4);
  });

  it("leaves the vertex without a step", () => {
    const [before, after] = [-1e-4, 1e-4].map(
      (d) => pointAt(TRAVEL[0] + d, anchors).pos,
    ) as [Vec3, Vec3];
    expect(Math.hypot(...before.map((v, i) => after[i]! - v))).toBeLessThan(
      0.01,
    );
  });

  it("hands over to the class, then gathers every point into one, as the film began", () => {
    // The point lands on the lowest place of the teacher's graph and rests before the wave starts.
    const landed = pointAt(TRAVEL[1], anchors).pos;
    const lowest = onCard([0, GRID.z], 0, -4, anchors.paperY);
    landed.forEach((v, i) => expect(v).toBeCloseTo(lowest[i]!, 6));
    pointAt(TEACH_BORN, anchors).pos.forEach((v, i) =>
      expect(v).toBeCloseTo(landed[i]!, 6),
    );
    const justBefore = pointAt(TRAVEL[1] - 0.001, anchors).pos;
    expect(landed[2] - justBefore[2]).toBeLessThan(0.02);
    // It stays the teacher's point, lifted with its graph.
    const teacher = pointAt(0.86, anchors);
    expect(teacher.show).toBe(1);
    expect(teacher.pos).toEqual(
      onCard([0, GRID.z], 0, -4 + LIFT, anchors.paperY),
    );
    expect(teachArrival(0)).toBeCloseTo(TEACH_BORN, 6);
    expect(teachArrival(10)).toBeGreaterThan(teachArrival(5));
    // The film ends in the opening's composition: one point, close, alone in the dark.
    const end = cameraAt(1, anchors);
    const home = pointAt(1, anchors);
    expect(home.show).toBe(1);
    expect(
      Math.hypot(
        end.pos[0] - home.pos[0],
        end.pos[1] - home.pos[1],
        end.pos[2] - home.pos[2],
      ),
    ).toBeLessThan(3);
    expect(lightAt(1)).toBe(0);
  });

  it("travels a pen line, not a ruler: on the plate it follows the axis, in the corridor it leans toward each page", () => {
    // On the plate the sideways motion only ever heads one way: from the vertex onto the axis line.
    let dir = 0;
    for (let p = 0.6005; pointAt(p, anchors).pos[2] < 5; p += 0.0005) {
      const dx =
        pointAt(p, anchors).pos[0] - pointAt(p - 0.0005, anchors).pos[0];
      if (Math.abs(dx) < 1e-9) continue;
      if (!dir) dir = Math.sign(dx);
      expect(Math.sign(dx)).toBe(dir);
    }
    const xs: number[] = [];
    for (let p = 0.64; p <= 0.79; p += 0.0015)
      xs.push(pointAt(p, anchors).pos[0]);
    expect(Math.min(...xs)).toBeLessThan(-0.4);
    // It swings back between pages instead of holding one side.
    let turns = 0;
    for (let i = 2; i < xs.length; i++)
      if ((xs[i]! - xs[i - 1]!) * (xs[i - 1]! - xs[i - 2]!) < 0) turns++;
    expect(turns).toBeGreaterThanOrEqual(6);
    // It moves smoothly: no step between neighbouring frames.
    let prev = pointAt(0.6, anchors).pos;
    for (let p = 0.6001; p <= 0.8; p += 0.0005) {
      const pos = pointAt(p, anchors).pos;
      expect(Math.hypot(pos[0] - prev[0], pos[2] - prev[2])).toBeLessThan(0.5);
      prev = pos;
    }
  });

  it("follows the point a step behind in Learn, so the point moves in the frame", () => {
    const offsets: number[] = [];
    for (const p of [0.66, 0.69, 0.72, 0.76]) {
      const cam = cameraAt(p, anchors);
      offsets.push(pointAt(p, anchors).pos[2] - cam.pos[2]);
    }
    // The point is ahead of the camera by different amounts as its speed changes: not pinned.
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThan(0.3);
  });

  it("makes the point a lamp in the dark and a printed mark on paper", () => {
    // The opening, Listen, Explore, the way through the dark and the last frame: night under it.
    for (const p of [0, 0.12, 0.33, 0.65, 0.74, 1])
      expect(groundAt(p)).toBeCloseTo(0, 2);
    // The lit plate and the teacher's sheet: paper under it.
    for (const p of [0.48, 0.57, 0.86, 0.94])
      expect(groundAt(p)).toBeGreaterThan(0.95);
    // It changes with what is under it, never in a step.
    for (let p = 0; p < 1; p += 0.001)
      expect(Math.abs(groundAt(p + 0.001) - groundAt(p))).toBeLessThan(0.12);
  });

  it("throws the lamp's light a little further for a low note", () => {
    expect(lampReachAt(W.listen[1])).toBeGreaterThan(lampReachAt(0) * 1.3);
  });

  it("softens the close shots and keeps whole diagrams sharp", () => {
    expect(lensAt(0)).toBe(1);
    expect(lensAt(1)).toBe(1);
    for (const p of [0.1, 0.3, 0.5, 0.7, 0.9])
      expect(lensAt(p)).toBeCloseTo(0.2, 2);
  });

  it("turns the words from pale to ink where both read equally well", () => {
    // Contrast on the picture's paper at the light where they change (WCAG relative luminance).
    let p = 0.36;
    while (worldAt(p) === "dark") p += 0.0005;
    const paper = 0.0025 + 0.85 * lightAt(p);
    const pale = 0.85;
    const ink = 0.011;
    const onPale = (pale + 0.05) / (paper + 0.05);
    const onInk = (paper + 0.05) / (ink + 0.05);
    expect(onPale).toBeGreaterThan(3);
    expect(onInk).toBeGreaterThan(3);
    expect(worldAt(0.5)).toBe("paper");
    expect(worldAt(0.7)).toBe("dark");
  });
});

describe("the run along the line", () => {
  /** How fast the point runs along its line on the paper at p. */
  const pace = (p: number) => {
    const d = 1e-4;
    const at = (q: number) =>
      anchors.onPlate([pointXAt(q), curveY(pointXAt(q))]);
    const [ax, az] = at(p - d);
    const [bx, bz] = at(p + d);
    return Math.hypot(bx - ax, bz - az) / (2 * d);
  };

  it("gathers speed as the hero leaves and comes to rest at the lowest place", () => {
    expect(pace(0.1)).toBeGreaterThan(pace(0.01) * 2);
    expect(pace(W.listen[1] - 0.001)).toBeLessThan(pace(0.1) * 0.1);
    expect(pace(0.24)).toBe(0);
  });

  it("sends its rings from where the point really is, also after Play", () => {
    for (const w of filmWaves(0.1, anchors, 3))
      expect(w.x).toBeGreaterThan(anchors.onPlate([0, -4])[0]);
    for (const w of filmWaves(0.1, anchors))
      expect(w.x).toBeLessThan(anchors.onPlate([0, -4])[0]);
  });
});

/**
 * Screens, with the room the page leaves for the picture beside or under the words of the whole film, and the
 * room it leaves for the print beside or under its own words. Measured on the page on 2026-12-24.
 */
const SCREENS: { size: [number, number]; film: Rect; print: Rect }[] = [
  { size: [320, 568], film: [0, 304, 320, 507], print: [0, 304, 320, 507] },
  { size: [390, 844], film: [0, 346, 390, 783], print: [0, 346, 390, 783] },
  { size: [768, 1024], film: [0, 362, 768, 955], print: [0, 362, 768, 955] },
  {
    size: [1024, 768],
    film: [524, 76, 1024, 699],
    print: [519, 76, 1024, 699],
  },
  {
    size: [1280, 720],
    film: [640, 76, 1280, 651],
    print: [534, 76, 1280, 651],
  },
  {
    size: [1366, 600],
    film: [644, 76, 1366, 531],
    print: [607, 76, 1366, 531],
  },
  {
    size: [1440, 900],
    film: [648, 76, 1440, 831],
    print: [542, 76, 1440, 831],
  },
  {
    size: [1920, 1080],
    film: [888, 76, 1920, 1011],
    print: [782, 76, 1920, 1011],
  },
];
/** The screen every shot is composed for. */
const DESKTOP = SCREENS.find((s) => s.size[0] === 1440)!;

/** What the film's camera sees at p: where a world position lands in the picture's room, 0 to 1 across and down. */
function lookAt(p: number, { size: [w, h], film, print } = DESKTOP) {
  const room = film.map((v, i) => v + (print[i]! - v) * printAt(p)) as Rect;
  const camera = new PerspectiveCamera(FOV, w / h, 0.1, 400);
  const shot = cameraAt(p, anchors);
  const { tall } = filmState(p, anchors);
  const { offsetX, offsetY, pullBack } = framing(w, h, room, tall);
  const target = new Vector3(...shot.target);
  camera.position
    .set(...shot.pos)
    .sub(target)
    .multiplyScalar(1 + (pullBack - 1) * fitAt(p))
    .add(target);
  camera.lookAt(target);
  camera.setViewOffset(w, h, offsetX, offsetY, w, h);
  camera.updateMatrixWorld();
  return (at: Vec3): [number, number] => {
    const { x, y } = new Vector3(...at).project(camera);
    return [
      (((x + 1) / 2) * w - room[0]) / (room[2] - room[0]),
      (((1 - y) / 2) * h - room[1]) / (room[3] - room[1]),
    ];
  };
}
const inPicture = (p: number, at: Vec3) => lookAt(p)(at);
const inside = ([x, y]: [number, number], margin = 0.03) =>
  Math.min(x, y, 1 - x, 1 - y) >= margin;
const onCurve = (x: number, height = anchors.ridge): Vec3 => {
  const [wx, wz] = anchors.onPlate([x, curveY(x)]);
  return [wx, anchors.paperY + height, wz];
};
const curve = Array.from({ length: 25 }, (_, i) => onCurve(-3 + i / 4));
const range = (from: number, to: number, step: number) =>
  Array.from(
    { length: Math.round((to - from) / step) + 1 },
    (_, i) => from + i * step,
  );

describe("one camera", () => {
  const gap = (u: Vec3, v: Vec3) =>
    Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  /** How fast the shot changes at p: its movement and its turning, against how far its subject is. */
  const speedAt = (p: number, d = 1e-5) => {
    const [u, v]: [CameraPose, CameraPose] = [
      cameraAt(p - d, anchors),
      cameraAt(p + d, anchors),
    ];
    return (
      (gap(u.pos, v.pos) + gap(u.target, v.target)) /
      gap(u.pos, u.target) /
      (2 * d)
    );
  };
  /** Where the camera stands still, because something else moves that you should watch (PLAN 5a). */
  const still = [
    [W.arrival[1], W.lift[0]],
    [W.lift[1], W.release[1]],
  ] as const;
  /** Where nobody can see it turn: only the lamp is left in the dark. */
  const unseen = (p: number) => p > W.release[1] - 0.001 && p < 0.656;

  it("stands still while the point runs, the page comes to light and the hand reads", () => {
    for (const [from, to] of still) {
      const there = cameraAt(from, anchors);
      for (const p of range(from, to, 0.004)) {
        const now = cameraAt(p, anchors);
        const stirred = gap(now.pos, there.pos) + gap(now.target, there.target);
        expect(stirred, `at ${p.toFixed(3)}`).toBeLessThan(1e-9);
      }
    }
  });

  it("never jumps to another speed, and never rushes a change of shot", () => {
    for (const p of range(0.002, 0.998, 0.0005)) {
      if (unseen(p)) continue;
      expect(
        Math.abs(speedAt(p + 2e-4) - speedAt(p - 2e-4)),
        `at ${p.toFixed(4)}`,
      ).toBeLessThan(6);
      expect(speedAt(p), `at ${p.toFixed(4)}`).toBeLessThan(150);
    }
  });

  it("turns around the lamp in the dark without moving it on the screen", () => {
    const from = inPicture(W.release[1], pointAt(W.release[1], anchors).pos);
    for (const p of range(...W.turnAround, 0.002)) {
      const at = inPicture(p, pointAt(p, anchors).pos);
      expect(Math.hypot(at[0] - from[0], at[1] - from[1])).toBeLessThan(0.3);
    }
    let last = from;
    for (const p of range(W.release[1], 0.66, 0.0005)) {
      const at = inPicture(p, pointAt(p, anchors).pos);
      expect(
        Math.hypot(at[0] - last[0], at[1] - last[1]),
        `at ${p.toFixed(4)}`,
      ).toBeLessThan(0.02);
      last = at;
    }
  });

  it("keeps the point in the picture all film long", () => {
    for (const p of range(0, 1, 0.004))
      expect(
        inside(inPicture(p, pointAt(p, anchors).pos)),
        `at ${p.toFixed(3)}`,
      ).toBe(true);
  });

  it("shows the whole graph upright, its axis level: a lower line is lower on the screen", () => {
    for (const p of [W.arrival[1], 0.15, 0.3, W.lift[0]]) {
      const seen = curve.map((at) => inPicture(p, at));
      for (const at of seen) expect(inside(at)).toBe(true);
      expect(Math.abs(seen[0]![1] - seen.at(-1)![1])).toBeLessThan(0.015);
      for (let i = 1; i <= 12; i++)
        expect(seen[i]![1]).toBeGreaterThan(seen[i - 1]![1]);
    }
  });

  it("shows the whole curve on the plate, its lowest place under the point, and the hand on it", () => {
    const made = curve.map((at) => inPicture(0.5, at));
    for (const at of made) expect(inside(at)).toBe(true);
    const lowest = made.reduce((u, v) => (v[1] > u[1] ? v : u));
    const point = inPicture(0.5, pointAt(0.5, anchors).pos);
    expect(Math.abs(lowest[0] - point[0])).toBeLessThan(0.06);
    expect(Math.abs(lowest[1] - point[1])).toBeLessThan(0.02);
    for (const p of range(...W.hand, 0.005))
      expect(inside(inPicture(p, onCurve(handAt(p).x)))).toBe(true);
  });

  it("holds the whole print while it lies there, down to the last Braille dot, as large as its room allows", () => {
    const { items, widthMm, heightMm } = plate.layout.graphic;
    const ink = items
      .flatMap((i) =>
        i.kind === "braille"
          ? brailleDots(i.text, i.at)
          : "points" in i
            ? i.points
            : [],
      )
      .map(([x, y]): Vec3 => [
        (x! - widthMm / 2) / MM_PER_UNIT,
        anchors.paperY,
        (y! - heightMm / 2) / MM_PER_UNIT,
      ]);
    for (const screen of SCREENS)
      for (const p of [W.lift[1], 0.53, W.release[1]]) {
        const seen = ink.map(lookAt(p, screen));
        const at = `${screen.size.join(" by ")} at ${p}`;
        for (const place of seen) expect(inside(place, 0.015), at).toBe(true);
        const across = seen.map(([x]) => x);
        const wide = Math.max(...across) - Math.min(...across);
        expect(wide, at).toBeGreaterThan(0.75);
      }
  });

  it("shows every Learn page whole before the point passes it, and beside its path", () => {
    FIELD_IDS.forEach((id, k) => {
      const [cx, cz] = fieldCenter(k);
      const half = FIELD.width / 2;
      // A page stands at 70 degrees and is at most as high as it is wide.
      const corners = [-1, 1].flatMap((side): Vec3[] => [
        [cx + side * half, anchors.paperY, cz],
        [cx + side * half, anchors.paperY + half * 1.5, cz + 1],
      ]);
      const whole = range(fieldPing(k, anchors), 0.78, 0.001).filter((p) =>
        corners.every((at) => inside(inPicture(p, at), 0)),
      );
      expect(whole.length, id).toBeGreaterThan(10);
      const passing = range(0.64, 0.78, 0.001)
        .map((p) => pointAt(p, anchors).pos)
        .filter(([, , z]) => Math.abs(z - cz) < 1.5);
      for (const [x] of passing) expect(x).toBeGreaterThan(cx + half + 0.1);
    });
  });

  /** Whether all four corners of the class are in the picture, this far from its edge or further. */
  const wholeClass = (p: number, margin: number) => {
    const x = 1.5 * GRID.cardW + GRID.gap;
    const z = 1.5 * GRID.cardH + GRID.gap;
    return [
      [-x, -z],
      [x, -z],
      [x, z],
      [-x, z],
    ].every(([cx, cz]) =>
      inside(inPicture(p, [cx!, anchors.paperY, GRID.z + cz!]), margin),
    );
  };

  it("shows the whole class from the teacher's wave until the points gather", () => {
    for (const p of [0.83, 0.86, 0.9, 0.93, 0.955])
      expect(wholeClass(p, 0.01), `at ${p}`).toBe(true);
  });

  it("brings the class out of the dark around the point, with its own words and never cut", () => {
    const words = CHAPTERS.find((c) => c.id === "teach")!.start;
    for (const p of range(0.7, words, 0.005)) expect(classShowAt(p)).toBe(0);
    expect(classShowAt(W.teach[0])).toBe(1);
    for (const p of range(words, W.teach[0], 0.001))
      if (classShowAt(p) > 0.6)
        expect(wholeClass(p, -0.06), `at ${p.toFixed(3)}`).toBe(true);
  });

  it("puts the class's sheets away before it comes down to the last point", () => {
    // Every student has found the place while the sheets are still fully there.
    expect(classShowAt(W.find[1])).toBe(1);
    // No sheet is cut at the edge of the picture while you can still make it out.
    for (const p of range(W.converge[0], 1, 0.002))
      if (classShowAt(p) > 0.2)
        expect(wholeClass(p, -0.02), `at ${p.toFixed(3)}`).toBe(true);
  });
});
