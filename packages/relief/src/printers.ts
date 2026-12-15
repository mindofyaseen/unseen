import { DEFAULT_HEIGHTS, type ReliefHeights } from "./index";

/**
 * 3D printer and slicer presets (F32, ADR-057). Each preset sets the relief heights so every
 * raised part is a whole number of layers (a Braille dot of 0.7 mm on 0.2 mm layers prints as
 * 0.6 or 0.8 by chance; snapped, it prints the same every time), and for FDM printers gives the
 * slicer settings that make dots crisp: thin layers, no supports, ironing off the dots, a brim.
 */

export interface PrinterPreset {
  id: string;
  label: string;
  kind: "fdm" | "resin";
  layerMm: number;
  /** Extra base thickness for a stiff plate. */
  baseMm: number;
  /** Slicer settings, as a PrusaSlicer or Orca config (`key = value`). Empty for resin. */
  slicer: Record<string, string>;
  advice: string;
}

export const PRINTER_PRESETS: readonly PrinterPreset[] = [
  {
    id: "fdm-fine",
    label: "FDM printer, 0.4 mm nozzle, fine (best Braille)",
    kind: "fdm",
    layerMm: 0.12,
    baseMm: 2.04,
    slicer: {
      layer_height: "0.12",
      first_layer_height: "0.2",
      perimeters: "3",
      top_solid_layers: "5",
      bottom_solid_layers: "4",
      fill_density: "20%",
      fill_pattern: "gyroid",
      support_material: "0",
      brim_width: "3",
      seam_position: "rear",
      ironing: "0",
    },
    advice: "Print in PLA, flat side down, with no supports. About 2 to 4 hours on most printers.",
  },
  {
    id: "fdm-draft",
    label: "FDM printer, 0.4 mm nozzle, quick draft",
    kind: "fdm",
    layerMm: 0.2,
    baseMm: 2.0,
    slicer: {
      layer_height: "0.2",
      first_layer_height: "0.2",
      perimeters: "2",
      top_solid_layers: "4",
      bottom_solid_layers: "3",
      fill_density: "15%",
      fill_pattern: "grid",
      support_material: "0",
      brim_width: "3",
      seam_position: "rear",
      ironing: "0",
    },
    advice: "Fast, for checking the shape. Braille dots come out rougher; use the fine preset for a student's copy.",
  },
  {
    id: "resin",
    label: "Resin printer (MSLA), 0.05 mm layers",
    kind: "resin",
    layerMm: 0.05,
    baseMm: 1.5,
    slicer: {},
    advice: "Print flat on the plate with no supports, wash and cure fully: uncured resin must never reach a student's fingers.",
  },
];

/** Round each height to whole layers, never below one layer. */
export function snapHeights(heights: ReliefHeights, layerMm: number): ReliefHeights {
  // Halves round up (a small epsilon beats float error such as 0.7 / 0.2 = 3.4999): taller dots read better.
  const snap = (v: number) => Math.max(1, Math.round(v / layerMm + 1e-9)) * layerMm;
  const out = { ...heights };
  for (const k of Object.keys(out) as (keyof ReliefHeights)[]) out[k] = Number(snap(out[k]).toFixed(4));
  return out;
}

/** The relief heights for a printer preset. */
export function presetHeights(preset: PrinterPreset): ReliefHeights {
  return snapHeights({ ...DEFAULT_HEIGHTS, base: preset.baseMm }, preset.layerMm);
}

/** The slicer settings as a config file a slicer can import (PrusaSlicer, Orca and SuperSlicer read `key = value`). */
export function slicerConfig(preset: PrinterPreset): string {
  const lines = Object.entries(preset.slicer).map(([k, v]) => `${k} = ${v}`);
  return `# Unseen relief: ${preset.label}\n# ${preset.advice}\n${lines.join("\n")}\n`;
}
