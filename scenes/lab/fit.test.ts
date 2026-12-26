import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { labPose } from "./fit";

/** Project a desk point through the pose and return CSS pixels. */
function project(
  pose: ReturnType<typeof labPose>,
  view: { w: number; h: number },
  p: [number, number, number],
): [number, number] {
  const cam = new PerspectiveCamera(34, view.w / view.h, 0.1, 400);
  cam.setViewOffset(view.w, view.h, pose.offsetX, pose.offsetY, view.w, view.h);
  cam.position.set(...pose.pos);
  cam.lookAt(new Vector3(...pose.target));
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  const v = new Vector3(...p).project(cam);
  return [((v.x + 1) / 2) * view.w, ((1 - v.y) / 2) * view.h];
}

describe("labPose", () => {
  const view = { w: 1440, h: 900 };
  const region = { cx: 0.5, cz: -0.4, w: 16, d: 12 };

  it("fits the region inside the box at one scale, centred", () => {
    const box: [number, number, number, number] = [80, 160, 760, 820];
    const pose = labPose(region, box, view, 34, 0.1);
    const [lx] = project(pose, view, [
      region.cx - region.w / 2,
      0.1,
      region.cz,
    ]);
    const [rx] = project(pose, view, [
      region.cx + region.w / 2,
      0.1,
      region.cz,
    ]);
    const [, ty] = project(pose, view, [
      region.cx,
      0.1,
      region.cz - region.d / 2,
    ]);
    const [, by] = project(pose, view, [
      region.cx,
      0.1,
      region.cz + region.d / 2,
    ]);
    // Width binds (680 px for 16 units); the depth is centred in the box's height.
    expect(lx).toBeCloseTo(80, 0);
    expect(rx).toBeCloseTo(760, 0);
    expect((ty + by) / 2).toBeCloseTo(490, 0);
    expect(by - ty).toBeCloseTo((680 / 16) * 12, 0);
  });

  it("keeps desk up as screen up", () => {
    const pose = labPose(region, [0, 0, 600, 600], view, 34, 0);
    const [, top] = project(pose, view, [region.cx, 0, region.cz - 1]);
    const [, bottom] = project(pose, view, [region.cx, 0, region.cz + 1]);
    expect(top).toBeLessThan(bottom);
  });
});
