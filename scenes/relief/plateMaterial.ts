import {
  Color,
  DataTexture,
  LinearFilter,
  MeshStandardMaterial,
  RGFormat,
  Vector2,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { DEFAULT_HEIGHTS } from "@unseen/relief";
import {
  WORD_BOXES,
  plateColorBody,
  plateEmissiveBody,
  plateFragmentHead,
  plateNormalBody,
  plateRoughnessBody,
  plateShadowBody,
  plateVertexBody,
  plateVertexHead,
} from "../film/shaders";
import { MM_PER_UNIT, type Plate } from "./plate";
import { ridgeField } from "./ridgeField";

/**
 * What makes the plate: how far it has lifted (0.03 flat to 1), how much is solid (0 to 1), the place
 * on it that turns solid first (its own x and z), which part of the screen is the picture's (in device
 * pixels from the bottom left, with a soft edge) and where words stand on the page.
 */
export interface PlateUniforms {
  uLift: { value: number };
  uSolid: { value: number };
  uFrom: { value: Vector2 };
  uPicture: { value: Vector4 };
  uWords: { value: Vector4[] };
  uGap: { value: number };
  uFeather: { value: number };
}

/** No words on the screen: the whole of it is the picture's. */
export const WHOLE_SCREEN = new Vector4(-1e5, -1e5, 1e5, 1e5);
/** No words on the page either: every box is far away. */
export const noWords = () =>
  Array.from({ length: WORD_BOXES }, () => new Vector4(1e5, 1e5, 1e5, 1e5));

/** The light a plate stands in. */
export interface SheetLight {
  /** How bright it makes a flat white sheet: 1 is the sheet's own white. */
  light: number;
  /** Whether the picture is tone mapped afterwards (three's NeutralToneMapping). */
  toned: boolean;
}

/**
 * The pigment that comes out as this colour of the design system where the light falls on it (Motion
 * Guide, "Light balance": the ink keeps its exact swatch). The tone mapping takes a little of the weakest
 * channel away from all three, so that much is given back first.
 */
export function pigment(hex: string, { light, toned }: SheetLight): Color {
  const c = new Color(hex);
  const low = Math.min(c.r, c.g, c.b);
  const lost = low < 0.04 ? Math.sqrt(low / 6.25) - low : 0.04;
  return c.addScalar(toned ? lost : 0).multiplyScalar(1 / light);
}

/** The surface turns back a little of the light before it reaches the ink. */
const REACHES_INK = 0.955;
/** The sides stand in the shade of their own line: about half of what the sheet gets reaches them. */
const ON_THE_SIDE = 0.5;

/**
 * The printed plate's material, shared by the film and the Lab: matte paper with ink on it, and the
 * drawing's own lines in cobalt with deeper sides, lifted out of the paper by `uLift` and made solid
 * outward from `uFrom` by `uSolid`. Braille dots rise one by one from left to right.
 */
export function plateMaterial(
  plate: Plate,
  uniforms: PlateUniforms,
  paperY: number,
  sheet: SheetLight,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.88, metalness: 0 });
  const top = { ...sheet, light: sheet.light * REACHES_INK };
  const side = { ...top, light: top.light * ON_THE_SIDE };
  const field = ridgeField(plate.layout.graphic);
  const ridge = new DataTexture(
    field.data,
    field.width,
    field.height,
    RGFormat,
  );
  ridge.minFilter = ridge.magFilter = LinearFilter;
  ridge.unpackAlignment = 1;
  ridge.needsUpdate = true;
  material.addEventListener("dispose", () => ridge.dispose());
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms, {
      uPaperY: { value: paperY },
      uBrailleH: { value: DEFAULT_HEIGHTS.braille / MM_PER_UNIT },
      uPlateSize: { value: new Vector2(plate.size[0], plate.size[2]) },
      uRidge: { value: ridge },
      uCobalt: { value: pigment("#283CB6", top) },
      uSide: { value: pigment("#1E318D", side) },
      uInk: { value: pigment("#141932", top) },
      uPaperColor: { value: new Color("#FCF8EF") },
      // The seam where light becomes solid: the sound's pale blue, never the point's orange.
      uEdge: { value: new Color("#8FA6FF") },
    });
    shader.vertexShader =
      plateVertexHead +
      shader.vertexShader.replace("#include <begin_vertex>", plateVertexBody);
    shader.fragmentShader =
      plateFragmentHead +
      shader.fragmentShader
        .replace("#include <color_fragment>", plateColorBody)
        .replace("#include <roughnessmap_fragment>", plateRoughnessBody)
        .replace("#include <normal_fragment_maps>", plateNormalBody)
        .replace("#include <emissivemap_fragment>", plateEmissiveBody)
        .replace("#include <aomap_fragment>", plateShadowBody);
  };
  return material;
}
