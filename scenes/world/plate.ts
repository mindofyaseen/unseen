import { BufferAttribute, BufferGeometry } from "three";
import { layoutTactile, pointOnPage, type TactileLayout } from "@unseen/braille";
import { pageToStl, readBinaryStl } from "@unseen/relief";
import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * The tactile relief plate (ADR-042): the very STL a student would 3D print, built by
 * `@unseen/relief`, shown as a mesh. World units are centimetres (1 unit = 10 mm), the plate
 * lies flat in the x, z plane with +y up, centred on the origin.
 */
export const MM_PER_UNIT = 10;

export interface Plate {
  geometry: BufferGeometry;
  layout: TactileLayout;
  /** Plate size in world units: width (x), height of the tallest feature (y), depth (z). */
  size: [number, number, number];
  triangles: number;
}

export function buildPlate(doc: TactileDoc, params?: Record<string, number>): Plate {
  const layout = layoutTactile(doc, { paper: "print-small", printText: false, params });
  const stl = pageToStl(layout.graphic);
  const { count, normals, vertices } = readBinaryStl(stl.bytes);
  const [W, H] = [layout.graphic.widthMm, layout.graphic.heightMm];
  const pos = new Float32Array(count * 9);
  const nrm = new Float32Array(count * 9);
  // STL: x right, y up the page (flipped), z out of the page. World: x right, y up, z toward the viewer.
  for (let i = 0; i < count * 3; i++) {
    const [x, y, z] = vertices[i]!;
    pos.set([(x - W / 2) / MM_PER_UNIT, z / MM_PER_UNIT, -(y - H / 2) / MM_PER_UNIT], i * 3);
    const [nx, ny, nz] = normals[Math.floor(i / 3)]!;
    nrm.set([nx, nz, -ny], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new BufferAttribute(nrm, 3));
  geometry.computeBoundingBox();
  return { geometry, layout, size: [stl.sizeMm[0] / MM_PER_UNIT, stl.sizeMm[2] / MM_PER_UNIT, stl.sizeMm[1] / MM_PER_UNIT], triangles: count };
}

/**
 * Where a diagram point (in the document's own units) sits on the plate, as world x and z.
 * Points outside the diagram's range stay on the edge of the plot, never off the plate.
 */
export function pointOnPlate(plate: Pick<Plate, "layout">, doc: Pick<TactileDoc, "space">, at: [number, number]): [number, number] {
  const { left, right, top, bottom } = plate.layout.plot;
  const [rx, ry] = pointOnPage(plate.layout, doc.space, at);
  const px = Math.min(right, Math.max(left, Number.isFinite(rx) ? rx : left));
  const py = Math.min(bottom, Math.max(top, Number.isFinite(ry) ? ry : bottom));
  const { widthMm: W, heightMm: H } = plate.layout.graphic;
  return [(px - W / 2) / MM_PER_UNIT, (py - H / 2) / MM_PER_UNIT];
}
