import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { filmAnchors } from "./anchors";
import {
  FILM_X,
  FOV,
  IDLE_PERIOD,
  cameraAt,
  curveY,
  pointAt,
  waveSize,
  type Vec3,
} from "./director";
import { opening } from "./opening";

const a = filmAnchors();
const frame = opening(a);

/** Where the film's own camera draws a world point, measured as the page's first frame is. */
const shot = cameraAt(0, a);
const camera = new PerspectiveCamera(FOV, 1.6, 0.1, 200);
camera.position.set(...shot.pos);
camera.lookAt(new Vector3(...shot.target));
camera.updateMatrixWorld();
const onCanvas = (at: Vec3): [number, number] => {
  const v = new Vector3(...at).project(camera);
  return [v.x * 1.6 * 500, -v.y * 500];
};

describe("the page's first frame", () => {
  it("puts the lamp where the film's camera looks", () => {
    const [x, y] = onCanvas(pointAt(0, a).pos);
    expect(x).toBeCloseTo(0, 3);
    expect(y).toBeCloseTo(0, 3);
  });

  it("draws the parabola where the film will draw it", () => {
    const drawn = [...frame.curve.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(
      (m) => [Number(m[1]), Number(m[2])] as const,
    );
    expect(drawn.length).toBeGreaterThan(5);
    drawn.forEach(([x, y], k) => {
      const at = FILM_X[0] + ((k * 8) / 400) * 3;
      const [wx, wz] = a.onPlate([at, curveY(at)]);
      const [cx, cy] = onCanvas([wx, a.paperY, wz]);
      expect(Math.abs(x - cx)).toBeLessThan(0.2);
      expect(Math.abs(y - cy)).toBeLessThan(0.2);
    });
  });

  it("lays each wave flat on the paper, as the film's waves lie", () => {
    const [px, , pz] = pointAt(0, a).pos;
    for (const k of [2, 4, 6]) {
      const { cy, rx, ry } = frame.breath[k]!;
      const phase = k / (frame.breath.length - 1);
      const { radius } = waveSize(curveY(FILM_X[0]), phase * IDLE_PERIOD);
      for (const turn of [0, 0.7, 2, 3.5, 5]) {
        const [x, y] = onCanvas([
          px + Math.cos(turn) * radius,
          a.paperY,
          pz + Math.sin(turn) * radius,
        ]);
        // On the drawn ellipse, to a thousandth of the picture.
        expect((x / rx) ** 2 + ((y - cy) / ry) ** 2).toBeCloseTo(1, 2);
      }
    }
  });

  it("lights the curve further along as the wave runs out, and ends in the dark", () => {
    const lit = frame.breath.map((b) => b.lit[1]);
    for (let i = 1; i < lit.length; i++)
      expect(lit[i]!).toBeGreaterThanOrEqual(lit[i - 1]!);
    expect(frame.breath.at(-1)!.light).toBe(0);
    expect(frame.breath[0]!.light).toBe(1);
  });

  it("lets the lamp's light fall away to nothing, never to an edge", () => {
    for (const { fade } of [frame.pool, frame.warm]) {
      for (let i = 1; i < fade.length; i++)
        expect(fade[i]!.opacity).toBeLessThanOrEqual(fade[i - 1]!.opacity);
      expect(fade[0]!.opacity).toBeCloseTo(1, 2);
      expect(fade.at(-1)!.opacity).toBe(0);
    }
  });
});
