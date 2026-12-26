import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  type MeshStandardMaterial,
} from "three";
import { DEFAULT_HEIGHTS } from "@unseen/relief";
import type { LabView } from "@/components/stage/store";
import { pointFragment, pointVertex } from "../film/shaders";
import { MM_PER_UNIT, buildPlate, type Plate } from "../relief/plate";
import { WHOLE_SCREEN, noWords, plateMaterial } from "../relief/plateMaterial";
import type { Region } from "./fit";
import { plotOf, type Plot } from "./plot";

const NIGHT = new Color("#07080C");
const PAPER = new Color("#FCF8EF");
/** How long the plate takes to rise out of the paper or settle back. */
const LIFT_SECONDS = 0.45;
/** The point's disc radius in CSS pixels, as the plot draws it. */
const POINT_PX = 8;

export const PAPER_Y = DEFAULT_HEIGHTS.base / MM_PER_UNIT;
const RIDGE = DEFAULT_HEIGHTS.data / MM_PER_UNIT;

/**
 * The 3D relief view of the Lab (PLAN 5b, "Touch copy and the 3D relief view"): on request, the very
 * plate a student would print lifts out of the paper under the studio light, with the point on it.
 * Everything else in the Lab is drawn by the plot itself, so it lines up on every screen.
 */
export class LabWorld {
  readonly scene = new Scene();
  /** Drawn after tone mapping: the orange point. */
  readonly overlay = new Scene();
  private readonly pointMat: ShaderMaterial;
  // White light, key to fill as 1 to 0.65 (Motion Guide, "Light balance"), together just enough that flat
  // paper comes out as the page's own paper: this view has no tone mapping, and the paper is warm itself.
  private readonly key = new DirectionalLight(new Color("#FFFFFF"), 2.62);
  private readonly fill = new HemisphereLight(
    new Color("#FFFFFF"),
    new Color("#D9D6CF"),
    1.24,
  );
  private readonly plateUniforms = {
    uLift: { value: 0.03 },
    uSolid: { value: 0 },
    uFrom: { value: new Vector2() },
    uPicture: { value: WHOLE_SCREEN },
    uWords: { value: noWords() },
    uGap: { value: 1 },
    uFeather: { value: 1 },
  };
  private plate: {
    key: string;
    plate: Plate;
    mesh: Mesh;
    diagram: Plot;
  } | null = null;
  private relief = 0;

  constructor() {
    this.scene.background = NIGHT.clone();
    this.key.position.set(-6, 9, -6);
    this.scene.add(this.key, this.key.target, this.fill);
    const pointGeo = new BufferGeometry();
    pointGeo.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(3), 3),
    );
    this.pointMat = new ShaderMaterial({
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      uniforms: {
        uPos: { value: [0, 0, 0] },
        uScale: { value: 40 },
        uGrow: { value: 1 },
        uPixelRatio: { value: 1 },
        // The relief view is lit paper: the point is always a printed mark here.
        uGround: { value: 1 },
        uShow: { value: 0 },
      },
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    });
    const point = new Points(pointGeo, this.pointMat);
    point.frustumCulled = false;
    this.overlay.add(point);
  }

  /** How far the plate has risen, eased (0 flat, 1 raised). */
  get reliefLevel(): number {
    return this.relief * this.relief * (3 - 2 * this.relief);
  }

  /** The whole printed plate on the desk, for framing the relief view: it lies centred on the origin. */
  plateRegion(view: LabView): Region {
    const { size } = this.ensurePlate(view).plate;
    return { cx: 0, cz: 0, w: size[0] * 1.08, d: size[2] * 1.08 };
  }

  /** Steps the lift toward the view's request. Returns true while it still moves. */
  update(
    view: LabView,
    f: { dt: number; ink: number; pixelRatio: number; distance: number },
  ): boolean {
    // The Home lift's pace (Motion Guide, "Touch copy"): 450 ms up, and Back to flat reverses from where it is.
    const target = view.relief ? 1 : 0;
    const step = f.dt / LIFT_SECONDS;
    this.relief =
      target > this.relief
        ? Math.min(target, this.relief + step)
        : Math.max(target, this.relief - step);
    const p = this.ensurePlate(view);
    const ease = this.reliefLevel;
    this.plateUniforms.uLift.value = 0.03 + 0.97 * ease;
    this.plateUniforms.uSolid.value = Math.min(1, this.relief * 1.4);
    (this.scene.background as Color).copy(NIGHT).lerp(PAPER, f.ink);

    const pu = this.pointMat.uniforms;
    if (view.point) {
      const [x, z] = p.diagram.toWorld(view.point);
      this.plateUniforms.uFrom.value.set(x, z);
      pu.uPos!.value = [
        x,
        PAPER_Y + RIDGE * this.plateUniforms.uLift.value + 0.02,
        z,
      ];
      pu.uShow!.value = 1;
    } else pu.uShow!.value = 0;
    pu.uScale!.value = POINT_PX * f.distance;
    pu.uPixelRatio!.value = f.pixelRatio;
    return this.relief !== target;
  }

  private ensurePlate(view: LabView): {
    plate: Plate;
    mesh: Mesh;
    diagram: Plot;
  } {
    const key = `${view.doc.id}|${JSON.stringify(view.params)}`;
    if (this.plate?.key === key) return this.plate;
    this.disposePlate();
    const plate = buildPlate(view.doc, { ...view.params });
    const mesh = new Mesh(
      plate.geometry,
      plateMaterial(plate, this.plateUniforms, PAPER_Y, {
        light: 1,
        toned: false,
      }),
    );
    this.scene.add(mesh);
    const diagram = plotOf(view.doc, view.params);
    const { cx, cz } = diagram.region;
    this.key.target.position.set(cx, PAPER_Y, cz);
    this.plateUniforms.uFrom.value.set(cx, cz);
    this.plate = { key, plate, mesh, diagram };
    return this.plate;
  }

  private disposePlate(): void {
    if (!this.plate) return;
    this.scene.remove(this.plate.mesh);
    this.plate.plate.geometry.dispose();
    (this.plate.mesh.material as MeshStandardMaterial).dispose();
    this.plate = null;
  }

  dispose(): void {
    this.disposePlate();
    this.pointMat.dispose();
  }
}
