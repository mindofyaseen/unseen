import { PRESET_CATEGORIES, presets } from "@unseen/engine";

/** The verified example library (eight STEM categories). Static and computed at build time. */
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    categories: PRESET_CATEGORIES.map((c) => ({
      ...c,
      docs: presets()
        .filter((p) => p.category === c.id)
        .map((p) => p.doc),
    })),
  });
}
